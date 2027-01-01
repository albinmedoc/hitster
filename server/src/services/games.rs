use super::audio::{AudioDurations, AudioStamp};
use crate::{
    games::{
        Game, GameMode, GamePayload, GameSettingsPayload, GameState, PackReadinessPayload, Player,
        PlayerPayload, PlayerState, Slot,
    },
    responses::{
        ClaimHitError, ConfirmSlotError, GuessSlotError, HitError, JoinGameError, LeaveGameError,
        SkipHitError, StartGameError, StopGameError, UpdateGameError,
    },
    services::{HitService, ServiceHandle},
};
use hitster_core::{Hit, HitId, User};
use itertools::sorted;
use parking_lot::Mutex;
use rand::{
    distr::{Alphanumeric, SampleString},
    prelude::SliceRandom,
    rng,
};
use rocket::http::Status;
use rocket::tokio::{
    sync::{Mutex as RoomMutex, OwnedMutexGuard},
    task::{JoinError, spawn_blocking},
};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    path::PathBuf,
    sync::{Arc, Weak},
};
use uuid::Uuid;

type RoomHandle = Arc<RoomMutex<RoomState>>;

struct RoomState {
    game: Option<Game>,
    lobby_revision: u64,
    readiness_check: Arc<RoomMutex<()>>,
    final_departure: Arc<Mutex<Option<PlayerPayload>>>,
    // Unlike the round's recycle pool, this records only titles shown in this room.
    revealed_hits: HashSet<Uuid>,
}

pub(crate) struct LockedRoom {
    service: Arc<GameService>,
    id: String,
    room: Option<(RoomHandle, OwnedMutexGuard<RoomState>)>,
}

pub(crate) struct RoomInstance {
    service: Arc<GameService>,
    id: String,
    handle: Weak<RoomMutex<RoomState>>,
    final_departure: Arc<Mutex<Option<PlayerPayload>>>,
}

impl RoomInstance {
    pub(crate) fn final_departure(&self) -> Option<PlayerPayload> {
        self.final_departure.lock().clone()
    }

    pub(crate) fn is_current(&self) -> bool {
        self.handle.upgrade().is_some_and(|handle| {
            self.service
                .rooms
                .lock()
                .get(&self.id)
                .is_some_and(|current| Arc::ptr_eq(current, &handle))
        })
    }
}

pub struct GameService {
    rooms: Mutex<HashMap<String, RoomHandle>>,
    hit_service: ServiceHandle<HitService>,
    audio: Arc<AudioDurations>,
}

pub(crate) struct StartPlan {
    player_count: usize,
    goal: u8,
    hit_duration: u8,
    lobby: Option<(RoomHandle, u64)>,
    audio: Arc<AudioDurations>,
    fresh: VecDeque<Hit>,
    remembered: VecDeque<Hit>,
}

pub(crate) struct VerifiedStart {
    plan: StartPlan,
    checked_files: Vec<(PathBuf, AudioStamp)>,
}

impl StartPlan {
    pub(crate) fn verify(mut self) -> Result<VerifiedStart, StartGameError> {
        let player_count = self.player_count;
        let required = required_hits(player_count, self.goal);
        let mut checked_files = Vec::new();
        // Verify enough to start, preferring fresh hits. Later draws revalidate their
        // chosen file before promoting it to the round.
        for hits in [&mut self.fresh, &mut self.remembered] {
            hits.make_contiguous().shuffle(&mut rng());
            let mut index = 0;
            while checked_files.len() < required && index < hits.len() {
                let path = hits[index].file();
                if let Some(stamp) = self.audio.playable(&path, self.hit_duration) {
                    checked_files.push((path, stamp));
                    index += 1;
                } else {
                    hits.remove(index);
                }
            }
        }

        if checked_files.len() < required {
            return Err(StartGameError {
                http_status_code: 409,
                message: format!(
                    "There aren't enough playable hits in the selected packs: {} hits have at least {} seconds of local audio; {} are required",
                    checked_files.len(),
                    self.hit_duration,
                    required
                ),
            });
        }

        Ok(VerifiedStart {
            plan: self,
            checked_files,
        })
    }
}

impl VerifiedStart {
    fn deal(self, service: &GameService, game: &mut Game) -> Result<(), StartGameError> {
        if self
            .checked_files
            .iter()
            .any(|(path, stamp)| AudioStamp::read(path) != Some(*stamp))
        {
            return Err(StartGameError {
                message: "Local hit audio changed while starting the game; try again".into(),
                http_status_code: 409,
            });
        }
        game.hits_remaining = self.plan.fresh;
        game.clip_id = Some(Uuid::new_v4());
        game.hits_remaining.extend(self.plan.remembered);
        game.remembered_hits.clear();
        game.state = GameState::Guessing;
        game.players.shuffle(&mut rng());
        game.players[0].state = PlayerState::Guessing;
        game.players[0].turn_player = true;
        for player in &mut game.players {
            let hit = game
                .hits_remaining
                .pop_front()
                .expect("start verified the opening deal");
            player.hits.push(hit.clone());
            game.remembered_hits.push(hit);
            player.tokens = game.start_tokens;
            player.slots = service.get_slots(&player.hits);
        }
        service.enqueue_availability_check(game.hits_remaining.front().cloned());
        Ok(())
    }
}

enum NextHit {
    Queued { index: usize },
    Recycled(VecDeque<Hit>),
}

impl NextHit {
    fn advance(self, game: &mut Game) {
        match self {
            Self::Queued { index } => {
                game.hits_remaining.drain(..index);
            }
            Self::Recycled(hits) => {
                game.hits_remaining = hits;
                game.remembered_hits = game.players.iter().flat_map(|p| &p.hits).cloned().collect();
            }
        }
    }
}

fn required_hits(player_count: usize, goal: u8) -> usize {
    (player_count * usize::from(goal) * 2).max(player_count + 1)
}

fn selected_hits(catalog: &HitService, packs: &[Uuid]) -> Vec<Hit> {
    let mut ids = HashSet::new();
    catalog
        .get_hits_for_packs(packs)
        .into_iter()
        // A catalog alias can outlive a hit update; only use the entry indexed by UUID.
        .filter(|hit| {
            catalog
                .get_hit(&HitId::Id(hit.id))
                .is_some_and(|canonical| std::ptr::eq(canonical, *hit))
                && ids.insert(hit.id)
        })
        .cloned()
        .collect()
}

fn unavailable_audio_message(seconds: u8) -> String {
    format!("The hit no longer has {seconds} seconds of playable local audio")
}

fn no_replacement_message(seconds: u8) -> String {
    format!("There is no other hit with at least {seconds} seconds of playable local audio")
}

#[derive(Clone, Copy)]
pub enum JoiningPlayer<'a> {
    Session(&'a str),
    Local(&'a str),
}

impl GameService {
    fn enqueue_availability_check(&self, hit: Option<Hit>) {
        if let Some(hit) = hit {
            self.hit_service.lock().queue_availability_check(hit);
        }
    }

    fn next_hit(&self, game: &Game) -> Option<NextHit> {
        let current = game.hits_remaining.front()?;
        let playable = |hit: &Hit| {
            self.audio
                .playable(&hit.file(), game.hit_duration)
                .is_some()
        };
        if let Some((index, _)) = game
            .hits_remaining
            .iter()
            .enumerate()
            .skip(1)
            .find(|(_, hit)| *hit != current && playable(hit))
        {
            return Some(NextHit::Queued { index });
        }

        let mut hits: VecDeque<_> = game
            .remembered_hits
            .iter()
            .filter(|hit| *hit != current && !game.players.iter().any(|p| p.hits.contains(hit)))
            .cloned()
            .collect();
        hits.make_contiguous().shuffle(&mut rng());
        while let Some(hit) = hits.front() {
            if playable(hit) {
                return Some(NextHit::Recycled(hits));
            }
            hits.pop_front();
        }
        None
    }

    pub fn new(hit_service: ServiceHandle<HitService>) -> Self {
        Self {
            hit_service,
            audio: Arc::default(),
            rooms: Mutex::default(),
        }
    }

    pub fn add(
        &self,
        creator: &User,
        mode: GameMode,
        name: &str,
        settings: Option<&GameSettingsPayload>,
        publish: impl FnOnce(&GamePayload),
    ) -> GamePayload {
        let game = self.new_game(creator, mode, name, settings);
        self.register(game, publish)
    }

    pub(crate) async fn add_solo(
        self: &Arc<Self>,
        creator: User,
        name: String,
        settings: Option<GameSettingsPayload>,
    ) -> Result<GamePayload, StartGameError> {
        let service = self.clone();
        spawn_blocking(move || {
            // Validate and deal the unpublished game before it can be found by a request.
            let mut game = service.new_game(&creator, GameMode::Solo, &name, settings.as_ref());
            service
                .plan_start(&game, None, &HashSet::new())
                .verify()?
                .deal(&service, &mut game)?;
            Ok(service.register(game, |_| {}))
        })
        .await
        .map_err(|_| StartGameError {
            message: "couldn't check local hit audio".into(),
            http_status_code: 500,
        })?
    }

    fn new_game(
        &self,
        creator: &User,
        mode: GameMode,
        name: &str,
        settings: Option<&GameSettingsPayload>,
    ) -> Game {
        let mut player = Player::from_session(creator, name);
        player.creator = true;
        let (hits_remaining, packs) = {
            let hs = self.hit_service.lock();
            (
                hs.copy_hits().into_iter().collect(),
                hs.get_packs().into_iter().map(|p| p.id).collect(),
            )
        };
        let mut game = Game {
            id: String::new(),
            players: vec![player],
            state: GameState::Open,
            hits_remaining,
            clip_id: None,
            hit_duration: 20,
            start_tokens: 2,
            goal: 10,
            hit: None,
            packs,
            mode,
            remembered_hits: vec![],
            last_scored: None,
        };
        if let Some(settings) = settings {
            self.apply_settings(&mut game, settings);
        }
        game
    }

    fn register(&self, mut game: Game, publish: impl FnOnce(&GamePayload)) -> GamePayload {
        let mut snapshot = GamePayload::from(&game);
        let mut rng = rng();
        let mut rooms = self.rooms.lock();
        game.id = loop {
            let id = Alphanumeric.sample_string(&mut rng, 8);
            if !rooms.contains_key(&id) {
                break id;
            }
        };
        snapshot.id = game.id.clone();
        let revealed_hits = game
            .players
            .iter()
            .flat_map(|player| &player.hits)
            .map(|hit| hit.id)
            .collect();
        rooms.insert(
            game.id.clone(),
            Arc::new(RoomMutex::new(RoomState {
                game: Some(game),
                lobby_revision: 0,
                readiness_check: Arc::default(),
                final_departure: Arc::default(),
                revealed_hits,
            })),
        );
        publish(&snapshot);
        snapshot
    }

    pub async fn get_all(&self, user: Option<&User>) -> Vec<GamePayload> {
        let rooms: Vec<_> = self.rooms.lock().values().cloned().collect();
        let mut games = Vec::new();
        for room in rooms {
            let room = room.lock().await;
            if let Some(game) = room.game.as_ref()
                && game.mode != GameMode::Solo
                && (game.mode == GameMode::Public
                    || user.is_some_and(|user| {
                        game.players.iter().any(|p| {
                            p.id == user.id && (game.mode == GameMode::Private || p.creator)
                        })
                    }))
            {
                games.push(game.into());
            }
        }
        games
    }

    pub(crate) async fn room(self: &Arc<Self>, id: &str) -> LockedRoom {
        // Never await a room while holding the registry. Removal takes the locks in
        // the other direction and tombstones the old handle for existing waiters.
        let handle = self.rooms.lock().get(id).cloned();
        let room = match handle {
            Some(handle) => Some((handle.clone(), handle.lock_owned().await)),
            None => None,
        };
        LockedRoom {
            service: self.clone(),
            id: id.into(),
            room,
        }
    }

    pub(crate) async fn pack_readiness(
        self: &Arc<Self>,
        id: &str,
        user: &User,
        draft: &GameSettingsPayload,
    ) -> Result<PackReadinessPayload, (Status, &'static str)> {
        let (handle, revision, lease, packs, player_count, goal, hit_duration) = {
            let locked = self.room(id).await;
            let (handle, room) = locked
                .room
                .as_ref()
                .ok_or((Status::NotFound, "game not found"))?;
            let game = room
                .game
                .as_ref()
                .ok_or((Status::NotFound, "game not found"))?;
            if !game.players.iter().any(|p| p.id == user.id && p.creator) {
                return Err((
                    Status::Forbidden,
                    "only the creator can check pack readiness",
                ));
            }
            if game.state != GameState::Open {
                return Err((Status::Conflict, "the game is already running"));
            }
            let lease = room.readiness_check.clone().try_lock_owned().map_err(|_| {
                (
                    Status::Conflict,
                    "a pack readiness check is already running",
                )
            })?;
            (
                handle.clone(),
                room.lobby_revision,
                lease,
                draft.packs.clone().unwrap_or_else(|| game.packs.clone()),
                game.players.len(),
                draft.goal.unwrap_or(game.goal),
                draft.hit_duration.unwrap_or(game.hit_duration),
            )
        };

        let use_all_packs = draft.packs.as_ref().is_some_and(Vec::is_empty);
        let service = self.clone();
        let (playable, _lease) = spawn_blocking(move || {
            let selected_paths = || {
                let catalog = service.hit_service.lock();
                let all_packs;
                let packs = if use_all_packs {
                    all_packs = catalog
                        .get_packs()
                        .into_iter()
                        .map(|p| p.id)
                        .collect::<Vec<_>>();
                    &all_packs
                } else {
                    &packs
                };
                selected_hits(&catalog, packs)
                    .into_iter()
                    .map(|hit| (hit.id, hit.file()))
                    .collect::<HashMap<_, _>>()
            };
            let selected = selected_paths();
            let baseline: Vec<_> = selected
                .values()
                .map(|path| (path, AudioStamp::read(path)))
                .collect();
            let mut playable = 0;
            let mut changed = false;
            for (path, before) in &baseline {
                if let Some(stamp) = service.audio.playable(path, hit_duration) {
                    playable += 1;
                    changed |= Some(stamp) != *before;
                }
            }
            // Check every candidate, including missing and unplayable audio, outside shared locks.
            if changed
                || baseline
                    .iter()
                    .any(|(path, before)| AudioStamp::read(path) != *before)
            {
                return Err((
                    Status::Conflict,
                    "local hit audio changed while checking pack readiness",
                ));
            }
            if selected_paths() != selected {
                return Err((
                    Status::Conflict,
                    "the selected hits changed while checking pack readiness",
                ));
            }
            // The blocking work owns the lease even if its HTTP caller goes away.
            Ok((playable, lease))
        })
        .await
        .map_err(|_| {
            (
                Status::InternalServerError,
                "couldn't check local hit audio",
            )
        })??;

        let locked = self.room(id).await;
        if !locked.room.as_ref().is_some_and(|(current, room)| {
            Arc::ptr_eq(current, &handle)
                && room.lobby_revision == revision
                && room
                    .game
                    .as_ref()
                    .is_some_and(|game| game.state == GameState::Open)
        }) {
            return Err((
                Status::Conflict,
                "the room changed while checking pack readiness",
            ));
        }

        Ok(PackReadinessPayload {
            playable,
            required: required_hits(player_count, goal),
            hit_duration,
            player_count,
        })
    }

    pub(crate) async fn leave_all(
        self: &Arc<Self>,
        user: &User,
        still_logged_off: impl Fn() -> bool + Clone + Send + 'static,
        publish_removed: impl Fn(String) + Clone + Send + 'static,
    ) {
        // Keep the original handles, not just IDs which may be reused while waiting.
        let rooms: Vec<_> = self
            .rooms
            .lock()
            .iter()
            .map(|(id, room)| (id.clone(), room.clone()))
            .collect();
        for (id, handle) in rooms {
            let room = LockedRoom {
                service: self.clone(),
                id,
                room: Some((handle.clone(), handle.lock_owned().await)),
            };
            if !room
                .get(Some(user))
                .is_some_and(|game| game.players.iter().any(|p| p.id == user.id))
            {
                continue;
            }
            let user = user.clone();
            let still_logged_off = still_logged_off.clone();
            let publish_removed = publish_removed.clone();
            let _ = room
                .blocking(move |room| {
                    let was_public = room
                        .get(Some(&user))
                        .is_some_and(|game| game.mode == GameMode::Public);
                    if still_logged_off()
                        && room.leave(&user, None).is_ok()
                        && was_public
                        && room.get(Some(&user)).is_none()
                    {
                        publish_removed(room.id.clone());
                    }
                })
                .await;
        }
    }

    fn apply_settings(&self, game: &mut Game, settings: &GameSettingsPayload) {
        if let Some(packs) = &settings.packs {
            game.packs = if packs.is_empty() {
                self.hit_service
                    .lock()
                    .get_packs()
                    .into_iter()
                    .map(|p| p.id)
                    .collect()
            } else {
                packs.clone()
            };
        }
        game.start_tokens = settings.start_tokens.unwrap_or(game.start_tokens);
        game.goal = settings.goal.unwrap_or(game.goal);
        game.hit_duration = settings.hit_duration.unwrap_or(game.hit_duration);
    }
    fn plan_start(
        &self,
        game: &Game,
        lobby: Option<(RoomHandle, u64)>,
        revealed_hits: &HashSet<Uuid>,
    ) -> StartPlan {
        let hits = selected_hits(&self.hit_service.lock(), &game.packs);
        let (remembered, fresh) = hits
            .into_iter()
            .partition(|hit| revealed_hits.contains(&hit.id));
        StartPlan {
            player_count: game.players.len(),
            goal: game.goal,
            hit_duration: game.hit_duration,
            lobby,
            audio: Arc::clone(&self.audio),
            fresh,
            remembered,
        }
    }

    fn reset_to_lobby(game: &mut Game) {
        game.state = GameState::Open;
        game.clip_id = None;
        game.hit = None;
        game.last_scored = None;
        game.hits_remaining.clear();
        for player in &mut game.players {
            player.state = PlayerState::Waiting;
            player.tokens = 0;
            player.hits.clear();
            player.slots.clear();
            player.turn_player = false;
            player.guess = None;
        }
    }

    pub fn get_slots(&self, hits: &[Hit]) -> Vec<Slot> {
        let mut slots = vec![];
        let years = sorted(hits.iter().map(|h| h.year).collect::<HashSet<_>>()).collect::<Vec<_>>();

        for i in 0..years.len() {
            if i == 0 {
                slots.push(Slot {
                    from_year: 0,
                    to_year: *years.get(i).unwrap(),
                    id: (slots.len() + 1) as u8,
                });
            }
            if i < years.len() - 1 {
                slots.push(Slot {
                    from_year: *years.get(i).unwrap(),
                    to_year: *years.get(i + 1).unwrap(),
                    id: (slots.len() + 1) as u8,
                });
            }
            if i == years.len() - 1 {
                slots.push(Slot {
                    from_year: *years.get(i).unwrap(),
                    to_year: 0,
                    id: (slots.len() + 1) as u8,
                });
            }
        }

        slots
    }

    pub fn get_winner(game: &Game) -> Option<Player> {
        game.players
            .iter()
            .find(|p| p.hits.len() >= game.goal as usize)
            .cloned()
    }
}

impl LockedRoom {
    pub(crate) async fn blocking<T: Send + 'static>(
        mut self,
        work: impl FnOnce(&mut Self) -> T + Send + 'static,
    ) -> Result<T, JoinError> {
        spawn_blocking(move || work(&mut self)).await
    }

    // Audio and SSE were available by room ID in multiplayer; solo requires the owner.
    pub(crate) fn get_for_transport(&self, user: Option<&User>) -> Option<&Game> {
        let game = self.room.as_ref()?.1.game.as_ref()?;
        (game.mode != GameMode::Solo || Self::is_owner(game, user)).then_some(game)
    }

    pub(crate) fn transport_instance(&self, user: Option<&User>) -> Option<RoomInstance> {
        self.get_for_transport(user)?;
        let (handle, room) = self.room.as_ref()?;
        Some(RoomInstance {
            service: self.service.clone(),
            id: self.id.clone(),
            handle: Arc::downgrade(handle),
            final_departure: room.final_departure.clone(),
        })
    }

    fn is_owner(game: &Game, user: Option<&User>) -> bool {
        user.is_some_and(|user| game.players.iter().any(|p| p.id == user.id && p.creator))
    }

    pub fn get(&self, user: Option<&User>) -> Option<&Game> {
        let game = self.get_for_transport(user)?;
        (game.mode != GameMode::Local || Self::is_owner(game, user)).then_some(game)
    }

    pub fn finish_if_won(&mut self, game: &mut Game) -> Option<Player> {
        let winner = GameService::get_winner(game)?;
        *game = self.stop(None).ok()?;
        Some(winner)
    }

    pub fn join(
        &mut self,
        user: &User,
        player: JoiningPlayer<'_>,
    ) -> Result<Player, JoinGameError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(room) = room
            && let Some(game) = room.game.as_mut()
            && game.mode != GameMode::Solo
        {
            if game.state != GameState::Open {
                Err(JoinGameError {
                    message: "the game is already running".into(),
                    http_status_code: 403,
                })
            } else if matches!(player, JoiningPlayer::Session(_))
                && game.players.iter().any(|p| p.id == user.id)
            {
                Err(JoinGameError {
                    message: "user is already part of this game".into(),
                    http_status_code: 409,
                })
            } else if matches!(player, JoiningPlayer::Session(_)) && game.mode == GameMode::Local {
                Err(JoinGameError {
                    message: "game not found".into(),
                    http_status_code: 404,
                })
            } else if matches!(player, JoiningPlayer::Local(_)) && game.mode != GameMode::Local {
                Err(JoinGameError {
                    message: "virtual players can only be added to local games".into(),
                    http_status_code: 409,
                })
            } else if matches!(player, JoiningPlayer::Local(_))
                && game.mode == GameMode::Local
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == user.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                Err(JoinGameError {
                    message: "only the creator can add virtual players to a game".into(),
                    http_status_code: 409,
                })
            } else {
                let plr = match player {
                    JoiningPlayer::Local(name) => Player {
                        name: name.into(),
                        ..Default::default()
                    },
                    JoiningPlayer::Session(name) => Player::from_session(user, name),
                };

                game.players.push(plr.clone());
                room.lobby_revision += 1;

                Ok(plr)
            }
        } else {
            Err(JoinGameError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub fn leave(
        &mut self,
        user: &User,
        player_id: Option<Uuid>,
    ) -> Result<Player, LeaveGameError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(room) = room
            && let Some(game) = room.game.as_mut()
        {
            if !game.players.iter().any(|p| p.id == user.id) {
                Err(LeaveGameError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                })
            } else if player_id.is_some()
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == user.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                Err(LeaveGameError {
                    message: "only the creator can kick other players from a game".into(),
                    http_status_code: 409,
                })
            } else if player_id.is_some()
                && !game
                    .players
                    .iter()
                    .any(|p| p.id == *player_id.as_ref().unwrap())
            {
                Err(LeaveGameError {
                    message: "a player with this id isn't part of this game".into(),
                    http_status_code: 409,
                })
            } else {
                let id = player_id.unwrap_or(user.id);
                let pos = game.players.iter().position(|p| p.id == id).unwrap();
                let creator = game.players[pos].creator;
                let turn_player = game.players[pos].turn_player;
                let continuing = game.players.iter().any(|p| p.id != id && !p.r#virtual);
                let next = if game.state != GameState::Open && game.players.len() > 2 && continuing
                {
                    self.service.next_hit(game)
                } else {
                    None
                };

                let idx = (pos + 1) % game.players.len();
                if creator {
                    game.players[idx].creator = true;
                }
                if turn_player {
                    game.players[idx].turn_player = true;
                }

                let plr = game.players.remove(pos);
                if !continuing {
                    *room.final_departure.lock() = Some((&plr).into());
                    room.game = None;
                } else if game.state != GameState::Open {
                    if let Some(next) = next {
                        next.advance(game);
                        game.clip_id = Some(Uuid::new_v4());
                        for player in &mut game.players {
                            player.guess = None;
                            player.state = if player.turn_player {
                                PlayerState::Guessing
                            } else {
                                PlayerState::Waiting
                            };
                        }
                        game.state = GameState::Guessing;
                        game.hit = None;
                        game.last_scored = None;
                    } else {
                        // A player must still be able to leave. Do not strand the other
                        // players in an active round with no suitable audio.
                        GameService::reset_to_lobby(game);
                    }
                }
                room.lobby_revision += 1;
                Ok(plr)
            }
        } else {
            Err(LeaveGameError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub(crate) fn prepare_start(&self, user: &User) -> Result<StartPlan, StartGameError> {
        let Some((handle, room)) = self.room.as_ref() else {
            return Err(StartGameError {
                message: "game not found".into(),
                http_status_code: 404,
            });
        };
        let game = self
            .get_for_transport(Some(user))
            .ok_or_else(|| StartGameError {
                message: "game not found".into(),
                http_status_code: 404,
            })?;
        if game.mode != GameMode::Solo && game.players.len() < 2 {
            return Err(StartGameError {
                message: "you need at least two players to start a game".into(),
                http_status_code: 409,
            });
        }
        if game.state != GameState::Open {
            return Err(StartGameError {
                http_status_code: 409,
                message: "the game is already running".into(),
            });
        }
        if !game.players.iter().any(|p| p.id == user.id && p.creator) {
            return Err(StartGameError {
                http_status_code: 403,
                message: "only the creator can start a game".into(),
            });
        }
        Ok(self.service.plan_start(
            game,
            Some((handle.clone(), room.lobby_revision)),
            &room.revealed_hits,
        ))
    }

    pub(crate) fn commit_start(&mut self, ready: VerifiedStart) -> Result<Game, StartGameError> {
        let Some((handle, guard)) = self.room.as_mut() else {
            return Err(StartGameError {
                message: "game not found".into(),
                http_status_code: 404,
            });
        };
        let room = &mut **guard;
        let game = room.game.as_mut().ok_or_else(|| StartGameError {
            message: "game not found".into(),
            http_status_code: 404,
        })?;
        if !ready
            .plan
            .lobby
            .as_ref()
            .is_some_and(|(original, revision)| {
                Arc::ptr_eq(handle, original) && room.lobby_revision == *revision
            })
        {
            return Err(StartGameError {
                message: "The room changed while checking audio; try starting again".into(),
                http_status_code: 409,
            });
        }
        ready.deal(&self.service, game)?;
        room.revealed_hits.extend(
            game.players
                .iter()
                .flat_map(|player| &player.hits)
                .map(|hit| hit.id),
        );
        room.lobby_revision += 1;
        Ok(game.clone())
    }

    pub fn stop(&mut self, user: Option<&User>) -> Result<Game, StopGameError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(game) = room.and_then(|room| room.game.as_mut()) {
            if let Some(u) = user
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == u.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                return Err(StopGameError {
                    http_status_code: 403,
                    message: "you are not the creator of this game".into(),
                });
            }

            if game.state == GameState::Open {
                return Err(StopGameError {
                    http_status_code: 409,
                    message: "the game isn't running".into(),
                });
            }

            GameService::reset_to_lobby(game);
            Ok(game.clone())
        } else {
            Err(StopGameError {
                http_status_code: 404,
                message: "game with that id not found".into(),
            })
        }
    }

    pub(crate) fn get_hit(
        &self,
        user: Option<&User>,
        hit_id: Option<Uuid>,
        clip_id: Option<Uuid>,
    ) -> Result<(PathBuf, AudioStamp), HitError> {
        let game = self.get_for_transport(user).ok_or_else(|| HitError {
            message: "game not found".into(),
            http_status_code: 404,
        })?;
        if game.state == GameState::Open {
            return Err(HitError {
                message: "game currently isn't running".into(),
                http_status_code: 409,
            });
        }
        if clip_id.is_some() && (hit_id.is_some() || clip_id != game.clip_id) {
            return Err(HitError {
                message: "The playback clip changed".into(),
                http_status_code: 409,
            });
        }
        let hit = match hit_id {
            Some(id) => game
                .players
                .iter()
                .flat_map(|p| &p.hits)
                .find(|h| h.id == id)
                .ok_or_else(|| HitError {
                    message: "the hit isn't currently revealed".into(),
                    http_status_code: 404,
                })?,
            None => game.hits_remaining.front().ok_or_else(|| HitError {
                message: unavailable_audio_message(game.hit_duration),
                http_status_code: 409,
            })?,
        };
        let path = hit.file();
        let stamp = self
            .service
            .audio
            .playable(&path, game.hit_duration)
            .ok_or_else(|| {
                if path.is_file() {
                    HitError {
                        message: unavailable_audio_message(game.hit_duration),
                        http_status_code: 409,
                    }
                } else {
                    HitError {
                        message: "hit file couldn't be found".into(),
                        http_status_code: 404,
                    }
                }
            })?;
        Ok((path, stamp))
    }

    pub fn guess(
        &mut self,
        user: &User,
        slot_id: Option<u8>,
        player_id: Option<Uuid>,
        clip_id: Option<Uuid>,
    ) -> Result<Game, GuessSlotError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(room) = room
            && let Some(game) = room.game.as_mut()
        {
            if !game.players.iter().any(|p| p.id == user.id) {
                return Err(GuessSlotError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                });
            } else if clip_id.is_some() && clip_id != game.clip_id {
                return Err(GuessSlotError {
                    message: "The playback clip changed; listen to the new clip before guessing"
                        .into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some() && game.mode != GameMode::Local {
                return Err(GuessSlotError {
                    message: "guesses for other players can only be submitted in local games"
                        .into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some()
                && game.mode == GameMode::Local
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == user.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                return Err(GuessSlotError {
                    message: "only the creator can submit guesses for virtual players".into(),
                    http_status_code: 409,
                });
            }

            let player_id = player_id.unwrap_or(user.id);
            let turn_player_pos =
                game.players
                    .iter()
                    .position(|p| p.turn_player)
                    .ok_or_else(|| GuessSlotError {
                        message: "there is no current turn to guess".into(),
                        http_status_code: 409,
                    })?;
            let pos = game
                .players
                .iter()
                .position(|p| p.id == player_id)
                .ok_or_else(|| GuessSlotError {
                    message: "player not found".into(),
                    http_status_code: 404,
                })?;

            if game.players.get(pos).unwrap().state != PlayerState::Guessing
                && game.players.get(pos).unwrap().state != PlayerState::Intercepting
            {
                return Err(GuessSlotError {
                    message: "this player cannot guess right now".into(),
                    http_status_code: 403,
                });
            } else if slot_id.is_some()
                && game.players.iter().any(|p| {
                    p.guess
                        .as_ref()
                        .map(|s| s.id == slot_id.unwrap())
                        .unwrap_or(false)
                })
            {
                return Err(GuessSlotError {
                    message: "this slot is already taken".into(),
                    http_status_code: 409,
                });
            } else if slot_id.is_some() && game.players.get(pos).unwrap().guess.is_some() {
                return Err(GuessSlotError {
                    message: "you already submitted a guess".into(),
                    http_status_code: 409,
                });
            } else if game.state == GameState::Intercepting
                && game.players.get(pos).unwrap().tokens == 0
            {
                return Err(GuessSlotError {
                    message: "this player doesn't have a token to intercept here".into(),
                    http_status_code: 403,
                });
            } else if slot_id.is_some()
                && !game
                    .players
                    .get(turn_player_pos)
                    .unwrap()
                    .slots
                    .iter()
                    .any(|s| s.id == slot_id.unwrap())
            {
                return Err(GuessSlotError {
                    message: "a guess with that id doesn't exist for the current turn player"
                        .into(),
                    http_status_code: 409,
                });
            } else if game.state == GameState::Guessing && slot_id.is_none() {
                return Err(GuessSlotError {
                    message: "this player needs to send a guess".into(),
                    http_status_code: 409,
                });
            }

            let unavailable = || {
                let recovery = if game.state == GameState::Intercepting {
                    "restore the audio or ask the host to stop and restart the game"
                } else {
                    "skip the hit or ask the host to stop the game"
                };
                GuessSlotError {
                    message: format!(
                        "{}; {recovery}",
                        unavailable_audio_message(game.hit_duration)
                    ),
                    http_status_code: 409,
                }
            };
            let current = game
                .hits_remaining
                .front()
                .cloned()
                .ok_or_else(unavailable)?;
            if self
                .service
                .audio
                .playable(&current.file(), game.hit_duration)
                .is_none()
            {
                return Err(unavailable());
            }

            if let Some(slot) = slot_id {
                game.players.get_mut(pos).unwrap().guess = game
                    .players
                    .get(turn_player_pos)
                    .unwrap()
                    .slots
                    .iter()
                    .find(|s| s.id == slot)
                    .cloned();
            }
            game.players.get_mut(pos).unwrap().state = PlayerState::Waiting;

            if game.state == GameState::Guessing {
                game.state = GameState::Intercepting;

                for i in 0..game.players.len() {
                    if i != turn_player_pos && game.players.get(i).unwrap().tokens > 0 {
                        game.players.get_mut(i).unwrap().state = PlayerState::Intercepting;
                    }
                }
            }

            if game.state == GameState::Intercepting {
                if pos != turn_player_pos && slot_id.is_some() {
                    game.players.get_mut(pos).unwrap().tokens -= 1;
                }

                if !game
                    .players
                    .iter()
                    .any(|p| p.state == PlayerState::Intercepting)
                {
                    let len = game.players.len();

                    let winners = game
                        .players
                        .iter()
                        .enumerate()
                        .filter(|(_, p)| {
                            p.guess
                                .as_ref()
                                .map(|s| {
                                    (s.from_year == 0 && current.year <= s.to_year)
                                        || (s.to_year == 0 && current.year >= s.from_year)
                                        || (s.from_year <= current.year
                                            && current.year <= s.to_year)
                                })
                                .unwrap_or(false)
                        })
                        .collect::<Vec<_>>();

                    if let Some(i) = winners.iter().find(|(_, p)| p.turn_player).map(|(i, _)| *i) {
                        let player = game.players.get_mut(i).unwrap();

                        player.hits.push(current.clone());
                        player.slots = self.service.get_slots(&player.hits);
                        game.last_scored = Some(player.clone());
                    } else if winners.len() == 1 {
                        let i = winners.first().map(|(i, _)| *i).unwrap();
                        let player = game.players.get_mut(i).unwrap();

                        player.hits.push(current.clone());
                        player.slots = self.service.get_slots(&player.hits);
                        game.last_scored = Some(player.clone());
                    }

                    room.revealed_hits.insert(current.id);
                    game.remembered_hits.push(current.clone());

                    game.state = GameState::Confirming;
                    game.hit = Some(current);
                    if game.mode == GameMode::Local {
                        let creator_pos = game.players.iter().position(|p| p.creator).unwrap();
                        game.players.get_mut(creator_pos).unwrap().state = PlayerState::Confirming;
                    } else {
                        game.players
                            .get_mut((turn_player_pos + 1) % len)
                            .unwrap()
                            .state = PlayerState::Confirming;
                    }
                }
            }

            Ok(game.clone())
        } else {
            Err(GuessSlotError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub fn confirm(&mut self, user: &User, confirm: bool) -> Result<Game, ConfirmSlotError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(game) = room.and_then(|room| room.game.as_mut()) {
            if !game.players.iter().any(|p| p.id == user.id) {
                return Err(ConfirmSlotError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                });
            } else if GameService::get_winner(game).is_some() {
                return Err(ConfirmSlotError {
                    message: "the game already has a winner".into(),
                    http_status_code: 409,
                });
            }

            let pos = game.players.iter().position(|p| p.id == user.id).unwrap();

            if game.players.get(pos).unwrap().state != PlayerState::Confirming {
                return Err(ConfirmSlotError {
                    message: "this player cannot confirm right now".into(),
                    http_status_code: 403,
                });
            }

            let turn_player_pos =
                game.players
                    .iter()
                    .position(|p| p.turn_player)
                    .ok_or_else(|| ConfirmSlotError {
                        message: "there is no current turn to confirm".into(),
                        http_status_code: 409,
                    })?;
            let next = self
                .service
                .next_hit(game)
                .ok_or_else(|| ConfirmSlotError {
                    message: no_replacement_message(game.hit_duration),
                    http_status_code: 409,
                })?;
            let previous = game.hits_remaining.front().cloned();
            if confirm && game.mode != GameMode::Solo {
                game.players.get_mut(turn_player_pos).unwrap().tokens += 1;
            }

            next.advance(game);
            if let Some(previous) = previous
                && !game.remembered_hits.contains(&previous)
            {
                game.remembered_hits.push(previous);
            }

            for p in game.players.iter_mut() {
                p.guess = None;
                p.state = PlayerState::Waiting;
            }

            game.state = GameState::Guessing;
            game.clip_id = Some(Uuid::new_v4());
            game.hit = None;
            game.last_scored = None;
            game.players.get_mut(turn_player_pos).unwrap().turn_player = false;

            let len = game.players.len();

            if let Some(p) = game.players.get_mut((turn_player_pos + 1) % len) {
                p.turn_player = true;
                p.state = PlayerState::Guessing;
            }

            self.service
                .enqueue_availability_check(game.hits_remaining.front().cloned());

            Ok(game.clone())
        } else {
            Err(ConfirmSlotError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub fn skip(
        &mut self,
        user: &User,
        player_id: Option<Uuid>,
    ) -> Result<(Game, Hit), SkipHitError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(room) = room
            && let Some(game) = room.game.as_mut()
        {
            if !game.players.iter().any(|p| p.id == user.id) {
                return Err(SkipHitError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some() && game.mode != GameMode::Local {
                return Err(SkipHitError {
                    message: "hits of other players can only be skipped in local games".into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some()
                && game.mode == GameMode::Local
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == user.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                return Err(SkipHitError {
                    message: "only the creator can skip hits of virtual players".into(),
                    http_status_code: 409,
                });
            }

            let player_id = player_id.unwrap_or(user.id);
            let pos = game
                .players
                .iter()
                .position(|p| p.id == player_id)
                .ok_or_else(|| SkipHitError {
                    message: "player not found".into(),
                    http_status_code: 404,
                })?;

            if game.players.get(pos).unwrap().state != PlayerState::Guessing {
                return Err(SkipHitError {
                    message: "this player cannot skip right now".into(),
                    http_status_code: 403,
                });
            } else if game.players.get(pos).unwrap().tokens == 0 {
                return Err(SkipHitError {
                    message: "this player doesn't have a token to skip here".into(),
                    http_status_code: 403,
                });
            }

            let no_replacement = || SkipHitError {
                message: no_replacement_message(game.hit_duration),
                http_status_code: 409,
            };
            let next = self.service.next_hit(game).ok_or_else(no_replacement)?;
            let current = game
                .hits_remaining
                .front()
                .cloned()
                .ok_or_else(no_replacement)?;
            next.advance(game);
            game.clip_id = Some(Uuid::new_v4());
            game.players[pos].tokens -= 1;
            room.revealed_hits.insert(current.id);
            game.remembered_hits.push(current.clone());

            self.service
                .enqueue_availability_check(game.hits_remaining.front().cloned());

            Ok((game.clone(), current))
        } else {
            Err(SkipHitError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub(crate) fn replace_clip(
        &mut self,
        user: &User,
        expected: Uuid,
    ) -> Result<Uuid, (Status, String)> {
        let game = self
            .room
            .as_mut()
            .and_then(|(_, room)| room.game.as_mut())
            .ok_or_else(|| (Status::NotFound, "game not found".into()))?;
        if !game.players.iter().any(|p| p.id == user.id && p.creator) {
            return Err((
                Status::Forbidden,
                "only the room host can replace a clip".into(),
            ));
        }
        if game.state != GameState::Guessing
            || game.clip_id != Some(expected)
            || game.players.iter().any(|p| p.guess.is_some())
        {
            return Err((
                Status::Conflict,
                "the round or playback clip changed".into(),
            ));
        }

        // The host can report a browser-local failure even if the server file
        // validates. Select a distinct playable clip before changing anything.
        let next = self.service.next_hit(game).ok_or_else(|| {
            (
                Status::UnprocessableEntity,
                no_replacement_message(game.hit_duration),
            )
        })?;
        let discarded = game
            .hits_remaining
            .front()
            .expect("validated current clip")
            .id;
        next.advance(game);
        game.remembered_hits.retain(|hit| hit.id != discarded);
        let replacement = Uuid::new_v4();
        game.clip_id = Some(replacement);
        self.service
            .enqueue_availability_check(game.hits_remaining.front().cloned());
        Ok(replacement)
    }

    pub fn claim(
        &mut self,
        user: &User,
        player_id: Option<Uuid>,
    ) -> Result<(Game, Hit), ClaimHitError> {
        let room = self.room.as_mut().map(|(_, room)| &mut **room);

        if let Some(room) = room
            && let Some(game) = room.game.as_mut()
        {
            if !game.players.iter().any(|p| p.id == user.id) {
                return Err(ClaimHitError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some() && game.mode != GameMode::Local {
                return Err(ClaimHitError {
                    message: "hits of other players can only be claimed in local games".into(),
                    http_status_code: 409,
                });
            } else if player_id.is_some()
                && game.mode == GameMode::Local
                && !game
                    .players
                    .iter()
                    .find(|p| p.id == user.id)
                    .map(|p| p.creator)
                    .unwrap_or(false)
            {
                return Err(ClaimHitError {
                    message: "only the creator can claim hits of virtual players".into(),
                    http_status_code: 409,
                });
            }

            let player_id = player_id.unwrap_or(user.id);
            let pos = game
                .players
                .iter()
                .position(|p| p.id == player_id)
                .ok_or_else(|| ClaimHitError {
                    message: "player not found".into(),
                    http_status_code: 404,
                })?;

            if game.players.get(pos).unwrap().tokens < 3 {
                return Err(ClaimHitError {
                    message: "this player doesn't have enough tokens to claim a hit".into(),
                    http_status_code: 403,
                });
            }

            let no_replacement = || ClaimHitError {
                message: no_replacement_message(game.hit_duration),
                http_status_code: 409,
            };
            let next = self.service.next_hit(game).ok_or_else(no_replacement)?;
            let current = game
                .hits_remaining
                .front()
                .cloned()
                .ok_or_else(no_replacement)?;
            next.advance(game);
            let hit = game
                .hits_remaining
                .pop_front()
                .expect("validated claim draw");
            game.hits_remaining.push_front(current);
            let player = &mut game.players[pos];
            player.tokens -= 3;
            player.hits.push(hit.clone());
            player.slots = self.service.get_slots(&player.hits);
            room.revealed_hits.insert(hit.id);
            game.remembered_hits.push(hit.clone());

            self.service.enqueue_availability_check(Some(hit.clone()));

            Ok((game.clone(), hit))
        } else {
            Err(ClaimHitError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }

    pub fn update(
        &mut self,
        user: &User,
        settings: &GameSettingsPayload,
    ) -> Result<Game, UpdateGameError> {
        if let Some((_, guard)) = self.room.as_mut()
            && let room = &mut **guard
            && let Some(game) = room.game.as_mut()
        {
            if !game.players.iter().any(|p| p.id == user.id) {
                return Err(UpdateGameError {
                    message: "user is not part of this game".into(),
                    http_status_code: 409,
                });
            } else if game.state != GameState::Open {
                return Err(UpdateGameError {
                    message: "game is currently running".into(),
                    http_status_code: 403,
                });
            } else if !game
                .players
                .iter()
                .find(|p| p.id == user.id)
                .unwrap()
                .creator
            {
                return Err(UpdateGameError {
                    message: "user must be creator of the game".into(),
                    http_status_code: 409,
                });
            }

            self.service.apply_settings(game, settings);
            room.lobby_revision += 1;
            Ok(game.clone())
        } else {
            Err(UpdateGameError {
                message: "game not found".into(),
                http_status_code: 404,
            })
        }
    }
}

impl Drop for LockedRoom {
    fn drop(&mut self) {
        if let Some((handle, room)) = &self.room
            && room.game.is_none()
        {
            // Unregister only after the room's final events have been sent. Waiters
            // with the old handle see the tombstone and cannot retire a reused ID.
            let mut rooms = self.service.rooms.lock();
            if rooms
                .get(&self.id)
                .is_some_and(|current| Arc::ptr_eq(current, handle))
            {
                rooms.remove(&self.id);
            }
        }
    }
}

#[cfg(test)]
mod audio_tests;
