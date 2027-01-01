use crate::{
    GlobalEvent,
    games::{
        ClipPayload, ConfirmationPayload, CreateGamePayload, GameEvent, GameMode, GamePayload,
        GameSettingsPayload, GameState, JoinGamePayload, PackReadinessPayload, SlotPayload,
    },
    responses::{
        ClaimHitError, ConfirmSlotError, GamesResponse, GetGameError, GuessSlotError, HitError,
        JoinGameError, LeaveGameError, MessageResponse, SkipHitError, StartGameError,
        StopGameError, UpdateGameError,
    },
    services::{JoiningPlayer, ServiceStore},
    users::UserAuthenticator,
};
use rocket::{
    Shutdown, State,
    fs::NamedFile,
    futures::stream::{BoxStream, StreamExt},
    http::Status,
    response::{
        status::{Created, Custom},
        stream::{Event, EventStream, stream},
    },
    serde::json::Json,
    tokio::{
        select,
        sync::broadcast::{Sender, error::RecvError},
    },
};
use rocket_okapi::openapi;
use std::{default::Default, path::PathBuf};
use uuid::Uuid;

fn validate_player_name(name: &str) -> Result<&str, &'static str> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 32 || name.chars().any(char::is_control) {
        Err("player_name must contain 1 to 32 characters and no control characters")
    } else {
        Ok(trimmed)
    }
}

/// # Create a new game
///
/// Create a game with a display name for the creator and optional game settings.
/// The current session owns the game and can change its settings later.
/// Solo practice starts immediately if enough playable audio is available.

#[openapi(tag = "Games")]
#[post("/games", format = "json", data = "<data>")]
pub async fn create_game(
    data: Json<CreateGamePayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GlobalEvent>>,
) -> Result<Created<Json<GamePayload>>, Custom<Json<MessageResponse>>> {
    let error = |status, message| {
        Custom(
            status,
            Json(MessageResponse {
                message,
                r#type: "error".into(),
            }),
        )
    };
    let data = data.into_inner();
    let name = validate_player_name(&data.player_name)
        .map_err(|message| error(Status::BadRequest, message.into()))?;
    let mode = data.mode.unwrap_or(GameMode::Public);
    let service = serv.game_service();
    let game = if mode == GameMode::Solo {
        service
            .add_solo(user.0, name.to_owned(), data.settings)
            .await
            .map_err(|e| error(Status::new(e.http_status_code), e.message))?
    } else {
        service.add(&user.0, mode, name, data.settings.as_ref(), |game| {
            if mode == GameMode::Public {
                let _ = queue.send(GlobalEvent::CreateGame(game.clone()));
            }
        })
    };

    Ok(Created::new(format!("/games/{}", game.id)).body(Json(game)))
}

/// # Retrieve all currently known games
///
/// Get a flat overview over all current games.
/// The info returned by this call is currently identical to GET /games/game_id or POST /games/user_id calls, but that might change later.
/// The games returned by this call depend on the scope of the user cookie:
///
///   * If no user or an invalid user is provided, only public games are fetched
///
///   * If a valid user is provided, only public games and games created by this user are returned
///   * Solo sessions are never listed

#[openapi(tag = "Games")]
#[get("/games")]
pub async fn get_all_games(
    user: Option<UserAuthenticator>,
    serv: &State<ServiceStore>,
) -> Json<GamesResponse> {
    Json(GamesResponse {
        games: serv
            .game_service()
            .get_all(user.map(|u| u.0).as_ref())
            .await,
    })
}

/// # Join a game
///
/// Join an open game using the current session ID and a display name for this game.
/// Private games can be joined if the id is known, e.g. by sharing the game link.
/// Public games can be joined by everyone.

#[openapi(tag = "Games")]
#[patch("/games/<game_id>/join", format = "json", data = "<data>")]
pub async fn join_game(
    game_id: &str,
    data: Json<JoinGamePayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, JoinGameError> {
    let name = validate_player_name(&data.player_name).map_err(|message| JoinGameError {
        message: message.into(),
        http_status_code: 400,
    })?;
    add_player(game_id, JoiningPlayer::Session(name), user, serv, queue).await
}

/// # Add a virtual player to a local game
/// Only the creator can add players who share the same device in a local game.
#[openapi(tag = "Games")]
#[patch("/games/<game_id>/join/<player..>", rank = 1)]
pub async fn join_local_player(
    game_id: &str,
    player: PathBuf,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, JoinGameError> {
    let name = player
        .to_str()
        .filter(|name| !name.is_empty())
        .ok_or_else(|| JoinGameError {
            message: "a player name is required".into(),
            http_status_code: 400,
        })?;
    add_player(game_id, JoiningPlayer::Local(name), user, serv, queue).await
}

async fn add_player(
    game_id: &str,
    player: JoiningPlayer<'_>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, JoinGameError> {
    let mut room = serv.game_service().room(game_id).await;
    room.join(&user.0, player).map(|p| {
        let _ = queue.send(GameEvent {
            game_id: game_id.into(),
            event: "join".into(),
            players: Some(vec![(&p).into()]),
            ..Default::default()
        });
        Json(MessageResponse {
            message: "joined the game successfully".into(),
            r#type: "success".into(),
        })
    })
}

/// # (forcefully) leave a game
///
/// If called without any additional parameter, the authenticated user will leave the provided game.
/// If the authenticated user is the creator of said game, you can provide a player id to kick them from the game instead.

#[openapi(tag = "Games")]
#[patch("/games/<game_id>/leave/<player_id..>")]
pub async fn leave_game(
    game_id: &str,
    player_id: PathBuf,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    game_event_queue: &State<Sender<GameEvent>>,
    global_event_queue: &State<Sender<GlobalEvent>>,
) -> Result<Json<MessageResponse>, LeaveGameError> {
    let player_id = player_id.to_str().and_then(|p| Uuid::parse_str(p).ok());
    let game_id = game_id.to_owned();
    let game_event_queue = game_event_queue.inner().clone();
    let global_event_queue = global_event_queue.inner().clone();
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            let old_mode = room
                .get(Some(&user.0))
                .map(|g| g.mode)
                .unwrap_or(GameMode::Public);

            room.leave(&user.0, player_id).map(|p| {
                let _ = game_event_queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "leave".into(),
                    players: Some(vec![(&p).into()]),
                    ..Default::default()
                });

                let new_state = room.get(Some(&user.0)).map(|g| g.state).unwrap_or_else(|| {
                    if old_mode == GameMode::Public {
                        let _ =
                            global_event_queue.send(GlobalEvent::RemoveGame(game_id.to_string()));
                    }

                    GameState::Open
                });

                let _ = game_event_queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "change_state".into(),
                    state: Some(new_state),
                    clip_id: room.get(Some(&user.0)).and_then(|g| g.clip_id),
                    players: room
                        .get(Some(&user.0))
                        .map(|g| g.players.iter().map(|p| p.into()).collect::<Vec<_>>()),
                    ..Default::default()
                });

                Json(MessageResponse {
                    message: "left the game successfully".into(),
                    r#type: "success".into(),
                })
            })
        })
        .await
        .map_err(|_| LeaveGameError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Check pack readiness
///
/// The host of an open room can preview how many selected hits have enough local
/// audio for the current roster. Omitted settings use the room's saved values.
/// This check does not save draft settings or start the game.
#[openapi(tag = "Games")]
#[post(
    "/games/<game_id>/pack-readiness",
    format = "json",
    data = "<settings>"
)]
pub async fn pack_readiness(
    game_id: &str,
    settings: Json<GameSettingsPayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
) -> Result<Json<PackReadinessPayload>, Custom<Json<MessageResponse>>> {
    serv.game_service()
        .pack_readiness(game_id, &user.0, &settings)
        .await
        .map(Json)
        .map_err(|(status, message)| {
            Custom(
                status,
                Json(MessageResponse {
                    message: message.into(),
                    r#type: "error".into(),
                }),
            )
        })
}

/// # Start a game
///
/// Only the creator of a game can start it. The selected packs must contain enough
/// hits with at least the configured duration of playable local audio.

#[openapi(tag = "Games")]
#[patch("/games/<game_id>/start")]
pub async fn start_game(
    game_id: &str,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, StartGameError> {
    let game_svc = serv.game_service();
    let plan = game_svc.room(game_id).await.prepare_start(&user.0)?;
    let plan = rocket::tokio::task::spawn_blocking(move || plan.verify())
        .await
        .map_err(|_| StartGameError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })??;
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    game_svc
        .room(&game_id)
        .await
        .blocking(move |room| {
            room.commit_start(plan).map(|g| {
                let _ = queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "change_state".into(),
                    state: Some(g.state),
                    clip_id: g.clip_id,
                    players: Some(g.players.iter().map(|p| p.into()).collect::<Vec<_>>()),
                    ..Default::default()
                });

                Json(MessageResponse {
                    message: "started game".into(),
                    r#type: "success".into(),
                })
            })
        })
        .await
        .map_err(|_| StartGameError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Stop a game
///
/// Only the creator of a game can stop it.

#[openapi(tag = "Games")]
#[patch("/games/<game_id>/stop")]
pub async fn stop_game(
    game_id: &str,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, StopGameError> {
    let mut room = serv.game_service().room(game_id).await;
    room.stop(Some(&user.0)).map(|g| {
        let _ = queue.send(GameEvent {
            game_id: game_id.into(),
            event: "change_state".into(),
            state: Some(GameState::Open),
            players: Some(g.players.iter().map(|p| p.into()).collect::<Vec<_>>()),
            ..Default::default()
        });

        Json(MessageResponse {
            message: "stopped game".into(),
            r#type: "success".into(),
        })
    })
}

/// # Get all info about a certain game
///
/// Retrieve all known info about a specific game.
/// The info here is currently identical with what you get with GET /games, but that might change later.

#[openapi(tag = "Games")]
#[get("/games/<game_id>")]
pub async fn get_game(
    game_id: &str,
    user: Option<UserAuthenticator>,
    serv: &State<ServiceStore>,
) -> Result<Json<GamePayload>, GetGameError> {
    let room = serv.game_service().room(game_id).await;
    match room.get(user.map(|u| u.0).as_ref()) {
        Some(g) => Ok(Json(g.into())),
        None => Err(GetGameError {
            message: "game id not found".into(),
            http_status_code: 404,
        }),
    }
}

/// # Subscribe to game events
///
/// All events that affect the game will be distributed via this event stream (Server-Side Events) in real-time.
/// The following table lists all the possible payloads that are provided as JSON:
///
/// <table>
///   <thead>
///     <th>Event Name</th>
///     <th>Key</th>
///     <th>Description</th>
///   </thead>
///   <tbody>
///     <tr>
///       <th>replace_clip</th>
///       <td>clip_id</td>
///       <td>Opaque playback identifier; also sent on start, turn advance and paid skip.</td>
///     </tr>
///     <tr>
///       <th rowSpan="6">change_state</th>
///     </tr>
///     <tr>
///       <td>hit</td>
///       <td>this field is set if the hit is flipped up, mostly when entering GameState.Confirming state</td>
///     </tr>
///     <tr>
///       <td>last_scored</td>
///       <td>this field is set when someone wins a hit, mostly when entering GameState.Confirming state</td>
///     </tr>
///     <tr>
///       <td>players</td>
///       <td>Array of player objects in the game</td>
///     </tr>
///     <tr>
///       <td>state</td>
///       <td>a state as specified within the GameState enum</td>
///     </tr>
///     <tr>
///       <td>winner</td>
///       <td>this field is set when a player wins the game, e.g. after someone claims a hit or guesses correctly</td>
///     </tr>
///     <tr>
///       <th rowSpan="3">claim</th>
///     </tr>
///     <tr>
///       <td>hit</td>
///       <td>the HitPayload that was just claimed</td>
///     </tr>
///     <tr>
///       <td>players</td>
///       <td>Array of players who claimed a hit</td>
///     </tr>
///     <tr>
///       <td>guess</td>
///       <td>players</td>
///       <td>Array of players who last updated their guess</td>
///     </tr>
///     <tr>
///       <td>join</td>
///       <td>players</td>
///       <td>Array of player objects who joined the game</td>
///     </tr>
///     <tr>
///       <td>leave</td>
///       <td>players</td>
///       <td>Array of player objects who left the game</td>
///     </tr>
///     <tr>
///       <th rowSpan="3">skip</th>
///     </tr>
///     <tr>
///       <td>hit</td>
///       <td>the HitPayload that was just skipped</td>
///     </tr>
///     <tr>
///       <td>players</td>
///       <td>Array of players who skipped a hit</td>
///     </tr>
///     <tr>
///       <td>update</td>
///       <td>settings</td>
///       <td>GameSettingsPayload with the updated game settings</td>
///     </tr>
///   </tbody>
/// </table>

#[openapi(tag = "Games")]
#[get("/games/<game_id>/events")]
pub async fn events(
    game_id: String,
    user: Option<UserAuthenticator>,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
    mut end: Shutdown,
) -> Result<EventStream<BoxStream<'static, Event>>, GetGameError> {
    let (instance, mut rx) = {
        let room = serv.game_service().room(&game_id).await;
        let instance = room
            .transport_instance(user.as_ref().map(|u| &u.0))
            .ok_or_else(|| GetGameError {
                message: "game id not found".into(),
                http_status_code: 404,
            })?;
        // Subscribe before releasing the authorized room, so the queue cannot
        // contain events from an earlier instance of this ID.
        (instance, queue.subscribe())
    };
    let stream = stream! {
        loop {
            let msg = select! {
                msg = rx.recv() => match msg {
                    Ok(msg) => msg,
                    Err(RecvError::Closed) => break,
                    Err(RecvError::Lagged(_)) => continue,
                },
                _ = &mut end => break,
            };

            if msg.game_id == game_id {
                let current = instance.is_current();
                // This payload comes from the authorized instance, not the shared queue.
                if let Some(player) = instance.final_departure() {
                    yield Event::json(&GameEvent {
                        players: Some(vec![player]),
                        room_closed: Some(true),
                        ..Default::default()
                    }).event("leave");
                    break;
                }
                if !current {
                    break;
                }
                yield Event::json(&msg).event(msg.event);
            }
        }
    };
    Ok(EventStream::from(stream.boxed()))
}

/// # Get the audio file for the current or a revealed hit
///
/// The audio files are trimmed (see FullHitPayload.playback_offset) and come in MP3 format.
/// If no hit_id is specified, the current hit will be fetched.
/// Pass the current clip_id to bind the request (and any retries) to one clip.
/// You can provide any hit_id of a hit that is currently in a player's possession to fetch that one instead.

#[openapi(tag = "Games")]
#[get("/games/<game_id>/hit/<hit_id..>?<clip_id>")]
pub async fn hit(
    game_id: &str,
    hit_id: PathBuf,
    clip_id: Option<&str>,
    user: Option<UserAuthenticator>,
    serv: &State<ServiceStore>,
) -> Result<NamedFile, HitError> {
    let hit_id = hit_id.to_str().and_then(|h| Uuid::parse_str(h).ok());
    let clip_id = clip_id
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| HitError {
            message: "invalid playback clip ID".into(),
            http_status_code: 400,
        })?;
    let (path, stamp) = serv
        .game_service()
        .room(game_id)
        .await
        .blocking(move |room| room.get_hit(user.as_ref().map(|u| &u.0), hit_id, clip_id))
        .await
        .map_err(|_| HitError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })??;
    let file = NamedFile::open(path).await.map_err(|_| HitError {
        message: "hit file couldn't be found".into(),
        http_status_code: 404,
    })?;
    // Validate the opened handle as well as the path, in case the asset was replaced
    // after the game service checked it but before this request opened it.
    if !file
        .file()
        .metadata()
        .await
        .is_ok_and(|metadata| stamp.matches(&metadata))
    {
        return Err(HitError {
            message: "Hit audio changed; try again".into(),
            http_status_code: 409,
        });
    }
    Ok(file)
}

/// # Guess a slot
///
/// When in GameState.Guessing or GameState.Intercepting, guess a slot that the player wants to place their bet in.
/// If its not the player's turn, you can leave the slot's id empty to don't step in.
/// By default the authenticated user will guess their slot.
/// When in a local game, the creator can guess for any virtual player by specifying the player id here.

#[openapi(tag = "Games")]
#[post(
    "/games/<game_id>/guess/<player_id..>",
    format = "json",
    data = "<slot>"
)]
pub async fn guess_slot(
    game_id: &str,
    player_id: PathBuf,
    slot: Json<SlotPayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, GuessSlotError> {
    let player_id = player_id.to_str().and_then(|p| Uuid::parse_str(p).ok());
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            let state = room
                .get(Some(&user.0))
                .map(|game| game.state)
                .unwrap_or(GameState::Guessing);
            room.guess(&user.0, slot.id, player_id, slot.clip_id)
                .map(|mut game| {
                    let _ = queue.send(GameEvent {
                        game_id: game_id.clone(),
                        event: "guess".into(),
                        players: game
                            .players
                            .iter()
                            .find(|p| p.id == player_id.unwrap_or(user.0.id))
                            .map(|p| vec![p.into()]),
                        ..Default::default()
                    });

                    if state != game.state {
                        let last_scored = game.last_scored.clone();
                        let hit = game.hits_remaining.front().cloned();
                        let winner = room.finish_if_won(&mut game);

                        let _ = queue.send(GameEvent {
                            game_id: game_id.clone(),
                            event: "change_state".into(),
                            state: Some(game.state),
                            players: Some(
                                game.players.iter().map(|p| p.into()).collect::<Vec<_>>(),
                            ),
                            hit: hit.and_then(|h| {
                                if game.state == GameState::Intercepting {
                                    None
                                } else {
                                    Some((&h).into())
                                }
                            }),
                            last_scored: last_scored.map(|p| (&p).into()),
                            winner: winner.as_ref().map(|p| p.into()),
                            ..Default::default()
                        });
                    }

                    Json(MessageResponse {
                        message: "guess submitted successfully".into(),
                        r#type: "success".into(),
                    })
                })
        })
        .await
        .map_err(|_| GuessSlotError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Confirm a guess
///
/// After guessing a song, confirm wether the guessing player needs to get a token for their guess.

#[openapi(tag = "Games")]
#[post("/games/<game_id>/confirm", format = "json", data = "<confirmation>")]
pub async fn confirm_slot(
    game_id: &str,
    confirmation: Json<ConfirmationPayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, ConfirmSlotError> {
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            room.confirm(&user.0, confirmation.confirm).map(|game| {
                let _ = queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "change_state".into(),
                    state: Some(game.state),
                    clip_id: game.clip_id,
                    players: Some(game.players.iter().map(|p| p.into()).collect::<Vec<_>>()),
                    ..Default::default()
                });

                Json(MessageResponse {
                    message: "confirmation received".into(),
                    r#type: "success".into(),
                })
            })
        })
        .await
        .map_err(|_| ConfirmSlotError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Skip a hit
///
/// Skip the current hit for the authenticated user.
/// When in a local game, the creator can skip a hit for any virtual player by specifying the player id.

#[openapi(tag = "Games")]
#[post("/games/<game_id>/skip/<player_id..>")]
pub async fn skip_hit(
    game_id: &str,
    player_id: PathBuf,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, SkipHitError> {
    let player_id = player_id.to_str().and_then(|p| Uuid::parse_str(p).ok());
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            room.skip(&user.0, player_id).map(|(game, hit)| {
                let _ = queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "skip".into(),
                    clip_id: game.clip_id,
                    players: game
                        .players
                        .iter()
                        .find(|p| p.id == player_id.unwrap_or(user.0.id))
                        .map(|p| vec![p.into()]),
                    hit: Some((&hit).into()),
                    ..Default::default()
                });

                Json(MessageResponse {
                    message: "skipped successfully".into(),
                    r#type: "success".into(),
                })
            })
        })
        .await
        .map_err(|_| SkipHitError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Replace a clip after a playback failure
///
/// The room host can replace the specified current clip before any guesses.
/// This does not spend tokens and does not reveal either hit. A stale clip
/// identifier returns 409 and no eligible replacement returns 422.
#[openapi(tag = "Games")]
#[post("/games/<game_id>/replace-clip", format = "json", data = "<clip>")]
pub async fn replace_clip(
    game_id: &str,
    clip: Json<ClipPayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<ClipPayload>, Custom<Json<MessageResponse>>> {
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    let error = |status, message| {
        Custom(
            status,
            Json(MessageResponse {
                message,
                r#type: "error".into(),
            }),
        )
    };
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            let clip_id = room
                .replace_clip(&user.0, clip.clip_id)
                .map_err(|(status, message)| error(status, message))?;
            let _ = queue.send(GameEvent {
                game_id,
                event: "replace_clip".into(),
                clip_id: Some(clip_id),
                ..Default::default()
            });
            Ok(Json(ClipPayload { clip_id }))
        })
        .await
        .map_err(|_| {
            error(
                Status::InternalServerError,
                "couldn't check local hit audio".into(),
            )
        })?
}

/// # Claim a hit
///
/// Claim a hit for the authenticated user.
/// When in a local game, the crator can claim a hit for a virtual player by specifying the player id.

#[openapi(tag = "Games")]
#[post("/games/<game_id>/claim/<player_id..>")]
pub async fn claim_hit(
    game_id: &str,
    player_id: PathBuf,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, ClaimHitError> {
    let player_id = player_id.to_str().and_then(|p| Uuid::parse_str(p).ok());
    let game_id = game_id.to_owned();
    let queue = queue.inner().clone();
    serv.game_service()
        .room(&game_id)
        .await
        .blocking(move |room| {
            room.claim(&user.0, player_id).map(|(mut game, hit)| {
                let _ = queue.send(GameEvent {
                    game_id: game_id.clone(),
                    event: "claim".into(),
                    players: game
                        .players
                        .iter()
                        .find(|p| p.id == player_id.unwrap_or(user.0.id))
                        .map(|p| vec![p.into()]),
                    hit: Some((&hit).into()),
                    ..Default::default()
                });

                if let Some(winner) = room.finish_if_won(&mut game) {
                    let _ = queue.send(GameEvent {
                        game_id: game_id.clone(),
                        event: "change_state".into(),
                        state: Some(game.state),
                        players: Some(game.players.iter().map(|p| p.into()).collect::<Vec<_>>()),
                        winner: Some((&winner).into()),
                        ..Default::default()
                    });
                }

                Json(MessageResponse {
                    message: "claimed hit successfully".into(),
                    r#type: "success".into(),
                })
            })
        })
        .await
        .map_err(|_| ClaimHitError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
}

/// # Update a game
///
/// A game's settings can be updated by the creator while it isn't running.

#[openapi(tag = "Games")]
#[patch("/games/<game_id>/update", format = "json", data = "<settings>")]
pub async fn update_game(
    game_id: &str,
    settings: Json<GameSettingsPayload>,
    user: UserAuthenticator,
    serv: &State<ServiceStore>,
    queue: &State<Sender<GameEvent>>,
) -> Result<Json<MessageResponse>, UpdateGameError> {
    let mut room = serv.game_service().room(game_id).await;
    room.update(&user.0, &settings).map(|_| {
        let _ = queue.send(GameEvent {
            game_id: game_id.into(),
            event: "update".into(),
            settings: Some(settings.into()),
            ..Default::default()
        });

        Json(MessageResponse {
            message: "game updated successfully".into(),
            r#type: "success".into(),
        })
    })
}
