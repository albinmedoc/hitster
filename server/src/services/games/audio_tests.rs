use super::*;
use hitster_core::{HitsterData, Pack};
use std::{
    fs,
    io::{self, Read, Seek, SeekFrom},
    path::PathBuf,
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};
use symphonia_core::io::MediaSource;
use time::OffsetDateTime;

struct Silence(PathBuf);

impl Silence {
    fn new() -> Self {
        let directory = std::env::temp_dir().join(format!("hitster-silence-{}", Uuid::new_v4()));
        fs::create_dir(&directory).unwrap();
        Self(directory)
    }

    fn hit(&self, name: &str, pack: Uuid, downloaded: bool) -> Hit {
        Hit {
            artist: "Silence".into(),
            title: name.into(),
            belongs_to: String::new(),
            year: 2000,
            packs: vec![pack],
            playback_offset: 37,
            id: Uuid::new_v4(),
            yt_id: self.0.join(name).into_os_string().into_string().unwrap(),
            last_modified: OffsetDateTime::UNIX_EPOCH,
            downloaded,
        }
    }

    fn write(&self, hit: &Hit, seconds: &str) {
        let output = Command::new("ffmpeg")
            .args([
                "-nostdin",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "anullsrc=r=44100:cl=stereo",
                "-t",
                seconds,
                "-c:a",
                "libmp3lame",
                "-b:a",
                "128k",
            ])
            .arg(hit.file())
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

impl Drop for Silence {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}

struct ReadHook<F> {
    file: fs::File,
    before_first_read: Option<F>,
}

impl<F: FnOnce() -> io::Result<()>> Read for ReadHook<F> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if let Some(hook) = self.before_first_read.take() {
            hook()?;
        }
        self.file.read(buf)
    }
}

impl<F> Seek for ReadHook<F> {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.file.seek(pos)
    }
}

impl<F: FnOnce() -> io::Result<()> + Send + Sync> MediaSource for ReadHook<F> {
    fn is_seekable(&self) -> bool {
        self.file.is_seekable()
    }

    fn byte_len(&self) -> Option<u64> {
        self.file.byte_len()
    }
}

#[test]
fn transient_audio_read_failure_is_retried_at_the_same_stamp() {
    let silence = Silence::new();
    let hit = silence.hit("retry", Uuid::new_v4(), true);
    silence.write(&hit, "1.000");
    let path = hit.file();
    let stamp = AudioStamp::read(&path).unwrap();
    let decodes = Arc::new(AtomicUsize::new(0));
    let mut audio = AudioDurations::default();
    let attempts = Arc::clone(&decodes);
    audio.source = Some(Box::new(move |_, file| {
        let attempt = attempts.fetch_add(1, Ordering::SeqCst);
        Box::new(ReadHook {
            file,
            before_first_read: Some(move || {
                if attempt == 0 {
                    Err(io::Error::other("injected local filesystem read error"))
                } else {
                    Ok(())
                }
            }),
        })
    }));
    assert_eq!(audio.playable(&path, 1), None);
    assert_eq!(AudioStamp::read(&path), Some(stamp));
    assert_eq!(audio.playable(&path, 1), Some(stamp));
    assert_eq!(audio.playable(&path, 2), None);
    assert_eq!(audio.playable(&path, 1), Some(stamp));
    assert_eq!(decodes.load(Ordering::SeqCst), 2);
}

async fn start(games: &Arc<GameService>, id: &str, host: &User) -> Result<Game, StartGameError> {
    let plan = games.room(id).await.prepare_start(host)?.verify()?;
    games.room(id).await.commit_start(plan)
}

async fn lobby(hits: Vec<Hit>, pack: Uuid, seconds: u8) -> (Arc<GameService>, User, String) {
    let hs = ServiceHandle::new(HitService::new(HitsterData::new(
        hits,
        vec![Pack {
            id: pack,
            name: "Fixture".into(),
            last_modified: OffsetDateTime::UNIX_EPOCH,
        }],
    )));
    let games = Arc::new(GameService::new(hs));
    let user = User {
        id: Uuid::new_v4(),
        name: "Host".into(),
        password: String::new(),
        tokens: vec![],
        r#virtual: true,
        permissions: Default::default(),
    };
    let game = games.add(&user, GameMode::Local, "Host", None, |_| {});
    games
        .room(&game.id)
        .await
        .join(&user, JoiningPlayer::Local("Guest"))
        .unwrap();
    games
        .room(&game.id)
        .await
        .update(
            &user,
            &GameSettingsPayload {
                hit_duration: Some(seconds),
                start_tokens: Some(3),
                goal: Some(1),
                packs: None,
            },
        )
        .unwrap();
    (games, user, game.id)
}

#[rocket::async_test]
async fn pack_readiness_counts_the_unique_playable_local_draft_without_saving_it() {
    use crate::{GameEvent, guest_onboarding_tests, services::ServiceStore};
    use rocket::tokio::sync::broadcast::Sender;
    use serde_json::{Value, json};

    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let silent = Silence::new();
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    let c = Uuid::new_v4();
    let mut shared = silent.hit("shared", a, false);
    shared.packs.push(b);
    silent.write(&shared, "2.000");
    let short = silent.hit("short", b, true);
    silent.write(&short, "1.999");
    let second = silent.hit("second", b, true);
    silent.write(&second, "2.000");
    let missing = silent.hit("missing", a, true);
    let corrupt = silent.hit("corrupt", b, true);
    fs::write(corrupt.file(), vec![0_u8; 20000]).unwrap();
    let unselected = silent.hit("unselected", c, true);
    silent.write(&unselected, "2.000");

    let store = client.rocket().state::<ServiceStore>().unwrap();
    let hits = store.hit_service();
    let (download, mut download_jobs) = rocket::tokio::sync::broadcast::channel(8);
    let (process, mut process_jobs) = rocket::tokio::sync::broadcast::channel(8);
    let (availability, mut availability_jobs) = rocket::tokio::sync::broadcast::channel(8);
    {
        let mut hits = hits.lock();
        hits.set_download_info(download, process);
        hits.set_availability_sender(availability);
        for id in [a, b, c] {
            hits.insert_pack(Pack {
                id,
                name: id.to_string(),
                last_modified: OffsetDateTime::UNIX_EPOCH,
            });
        }
        for hit in [shared, short, second, missing, corrupt, unselected] {
            hits.insert_hit(hit);
        }
    }
    let game: Value = client
        .post("/api/games")
        .json(&json!({"player_name": "Host", "mode": "Local", "settings": {"packs": [a]}}))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    let url = format!("/api/games/{}", game["id"].as_str().unwrap());
    assert_eq!(
        client
            .patch(format!("{url}/join/Guest"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    assert_eq!(
        client
            .patch(format!("{url}/join/Other"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    let before: Value = client.get(&url).dispatch().await.into_json().await.unwrap();
    let mut events = client
        .rocket()
        .state::<Sender<GameEvent>>()
        .unwrap()
        .subscribe();
    let response = client
        .post(format!("{url}/pack-readiness"))
        .json(&json!({"packs": [a, b, a], "hit_duration": 2, "goal": 3}))
        .dispatch()
        .await;
    assert_eq!(response.status(), Status::Ok);
    assert_eq!(
        response.into_json::<Value>().await.unwrap(),
        json!({
            "playable": 2, "required": 18, "hit_duration": 2, "player_count": 3
        })
    );
    let after: Value = client.get(&url).dispatch().await.into_json().await.unwrap();
    assert_eq!(after, before);
    assert!(events.try_recv().is_err());
    assert!(matches!(
        download_jobs.try_recv(),
        Err(rocket::tokio::sync::broadcast::error::TryRecvError::Empty)
    ));
    assert!(matches!(
        process_jobs.try_recv(),
        Err(rocket::tokio::sync::broadcast::error::TryRecvError::Empty)
    ));
    assert!(matches!(
        availability_jobs.try_recv(),
        Err(rocket::tokio::sync::broadcast::error::TryRecvError::Empty)
    ));

    // Just one second shorter makes the short file eligible. An empty draft pack
    // selection expands to all packs, as it does when these settings are saved.
    let all: Value = client
        .post(format!("{url}/pack-readiness"))
        .json(&json!({"packs": [], "hit_duration": 1, "goal": 1}))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert_eq!(
        all,
        json!({"playable": 4, "required": 6, "hit_duration": 1, "player_count": 3})
    );
}

#[rocket::async_test]
async fn pack_readiness_is_host_only_and_scoped_to_the_open_room() {
    use crate::{guest_onboarding_tests, services::ServiceStore};
    use serde_json::{Value, json};

    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let store = client.rocket().state::<ServiceStore>().unwrap();
    let games = store.game_service();
    let other = User {
        id: Uuid::new_v4(),
        name: "Other host".into(),
        password: String::new(),
        tokens: vec![],
        r#virtual: true,
        permissions: Default::default(),
    };
    let foreign = games.add(&other, GameMode::Private, "Other host", None, |_| {});
    let foreign_url = format!("/api/games/{}/pack-readiness", foreign.id);
    let join_url = format!("/api/games/{}/join", foreign.id);
    assert_eq!(
        client
            .patch(join_url)
            .json(&json!({"player_name": "Guest"}))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    assert_eq!(
        client
            .post(foreign_url)
            .json(&json!({}))
            .dispatch()
            .await
            .status(),
        Status::Forbidden
    );
    assert_eq!(
        client
            .post("/api/games/no-room/pack-readiness")
            .json(&json!({}))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );

    let game: Value = client.post("/api/games")
        .json(&json!({"mode": "Local", "player_name": "Host", "settings": {"hit_duration": 2, "goal": 1}}))
        .dispatch().await.into_json().await.unwrap();
    let url = format!("/api/games/{}/pack-readiness", game["id"].as_str().unwrap());
    let solo: Value = client
        .post(&url)
        .json(&json!({}))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert_eq!(
        solo,
        json!({"playable": 0, "required": 2, "hit_duration": 2, "player_count": 1})
    );

    let mut room = games.room(game["id"].as_str().unwrap()).await;
    room.room.as_mut().unwrap().1.game.as_mut().unwrap().state = GameState::Guessing;
    drop(room);
    assert_eq!(
        client.post(url).json(&json!({})).dispatch().await.status(),
        Status::Conflict
    );
}

#[rocket::async_test]
async fn pack_readiness_releases_room_and_catalog_locks_and_rejects_a_stale_roster() {
    use crate::{guest_onboarding_tests, services::ServiceStore};
    use rocket::tokio::{self, sync::mpsc, time::timeout};
    use serde_json::{Value, json};
    use std::{sync::mpsc as blocking_channel, time::Duration};

    const WATCHDOG: Duration = Duration::from_secs(3);
    let client = Arc::new(guest_onboarding_tests::client().await);
    guest_onboarding_tests::guest(&client).await;
    let store = client.rocket().state::<ServiceStore>().unwrap();
    let silent = Silence::new();
    let pack = Uuid::new_v4();
    let hit = silent.hit("gated-preview", pack, false);
    silent.write(&hit, "1.000");
    let hits = store.hit_service();
    hits.lock().insert_hit(hit);
    let (probing, mut entered) = mpsc::unbounded_channel();
    let (release, resume) = blocking_channel::channel();
    let resume = Arc::new(Mutex::new(Some(resume)));
    let mut games = GameService::new(hits.clone());
    Arc::get_mut(&mut games.audio).unwrap().source = Some(Box::new(move |_, file| {
        let resume = resume.clone();
        let probing = probing.clone();
        Box::new(ReadHook {
            file,
            before_first_read: Some(move || {
                let resume = resume.lock().take();
                if let Some(resume) = resume {
                    probing.send(()).unwrap();
                    resume.recv_timeout(WATCHDOG * 3).unwrap();
                }
                Ok(())
            }),
        })
    }));
    store.data.lock().game_service = Some(Arc::new(games));
    let room: Value = client.post("/api/games")
        .json(&json!({"mode": "Local", "player_name": "Host", "settings": {"packs": [pack], "hit_duration": 1, "goal": 1}}))
        .dispatch().await.into_json().await.unwrap();
    let room_url = format!("/api/games/{}", room["id"].as_str().unwrap());
    let check_url = format!("{room_url}/pack-readiness");
    let request = tokio::spawn({
        let client = client.clone();
        let check_url = check_url.clone();
        async move {
            client
                .post(check_url)
                .json(&json!({}))
                .dispatch()
                .await
                .status()
        }
    });
    timeout(WATCHDOG, entered.recv())
        .await
        .unwrap()
        .expect("preview entered cold audio read");
    let outcome = timeout(WATCHDOG, async {
        let duplicate = client
            .post(&check_url)
            .json(&json!({}))
            .dispatch()
            .await
            .status();
        let join = client
            .patch(format!("{room_url}/join/NewPlayer"))
            .dispatch()
            .await
            .status();
        let catalog_free = tokio::task::spawn_blocking(move || hits.lock().get_hits().len())
            .await
            .unwrap();
        (duplicate, join, catalog_free)
    })
    .await;
    release.send(()).unwrap();
    assert_eq!(request.await.unwrap(), Status::Conflict);
    assert_eq!(
        outcome.expect("scan blocked the room or catalog"),
        (Status::Conflict, Status::Ok, 1)
    );
    let result: Value = client
        .post(check_url)
        .json(&json!({}))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert_eq!(
        result,
        json!({"playable": 1, "required": 4, "hit_duration": 1, "player_count": 2})
    );
}

async fn assert_pack_readiness_rejects_midscan_change(
    initial_duration: &str,
    change: impl FnOnce(&GameService, &Silence, Hit),
) {
    use rocket::tokio::{self, sync::mpsc, time::timeout};
    use std::{sync::mpsc as blocking_channel, time::Duration};

    const WATCHDOG: Duration = Duration::from_secs(3);
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let hits = [silence.hit("a", pack, false), silence.hit("b", pack, false)];
    for hit in &hits {
        silence.write(hit, initial_duration);
    }
    let (mut games, host, id) = lobby(hits.to_vec(), pack, 1).await;
    let (probing, mut entered) = mpsc::unbounded_channel();
    let (release, resume) = blocking_channel::channel();
    let resume = Arc::new(Mutex::new(Some(resume)));
    let probes = AtomicUsize::new(0);
    Arc::get_mut(&mut Arc::get_mut(&mut games).unwrap().audio)
        .unwrap()
        .source = Some(Box::new(move |path, file| {
        let probe = probes.fetch_add(1, Ordering::SeqCst);
        let resume = resume.clone();
        let path = path.to_owned();
        let probing = probing.clone();
        Box::new(ReadHook {
            file,
            before_first_read: Some(move || {
                if probe < 2 {
                    probing.send(path).unwrap();
                }
                if probe == 1 {
                    let resume = resume.lock().take().unwrap();
                    resume.recv_timeout(WATCHDOG * 3).unwrap();
                }
                Ok(())
            }),
        })
    }));
    let draft = GameSettingsPayload {
        packs: Some(vec![pack]),
        hit_duration: None,
        start_tokens: None,
        goal: None,
    };
    let request = tokio::spawn({
        let games = games.clone();
        let host = host.clone();
        let id = id.clone();
        let draft = draft.clone();
        async move { games.pack_readiness(&id, &host, &draft).await }
    });
    let first = timeout(WATCHDOG, entered.recv()).await.unwrap().unwrap();
    let last = timeout(WATCHDOG, entered.recv()).await.unwrap().unwrap();
    assert_ne!(first, last);
    let counted = hits.into_iter().find(|hit| hit.file() == first).unwrap();
    change(&games, &silence, counted);
    release.send(()).unwrap();

    let status = request
        .await
        .unwrap()
        .map_or_else(|(status, _)| status, |_| Status::Ok);
    assert_eq!(status, Status::Conflict);
    assert_eq!(
        games
            .pack_readiness(&id, &host, &draft)
            .await
            .unwrap()
            .playable,
        1
    );
}

#[rocket::async_test]
async fn pack_readiness_rejects_a_counted_file_removed_during_the_last_probe() {
    assert_pack_readiness_rejects_midscan_change("1.000", |_, _, counted| {
        fs::remove_file(counted.file()).unwrap();
    })
    .await;
}

#[rocket::async_test]
async fn pack_readiness_rejects_selected_membership_changed_during_the_last_probe() {
    assert_pack_readiness_rejects_midscan_change("1.000", |games, _, mut counted| {
        counted.packs.clear();
        games.hit_service.lock().insert_hit(counted);
    })
    .await;
}

#[rocket::async_test]
async fn pack_readiness_rejects_an_unplayable_file_replaced_during_the_last_probe() {
    assert_pack_readiness_rejects_midscan_change("0.900", |_, silence, rejected| {
        silence.write(&rejected, "1.000");
    })
    .await;
}

#[rocket::async_test]
async fn start_selects_only_trimmed_audio_meeting_game_duration() {
    let silent = Silence::new();
    let pack = Uuid::new_v4();
    let valid: Vec<_> = (0..4)
        .map(|i| {
            let hit = silent.hit(&format!("exact-{i}"), pack, false);
            silent.write(&hit, "1.000");
            hit
        })
        .collect();
    let short = silent.hit("short", pack, true);
    silent.write(&short, "0.999");
    let corrupt = silent.hit("corrupt", pack, true);
    fs::write(corrupt.file(), vec![0_u8; 20000]).unwrap();
    let missing = silent.hit("missing", pack, true);
    let directory = silent.hit("directory", pack, true);
    fs::create_dir(directory.file()).unwrap();
    let other_pack = Uuid::new_v4();
    let outside = silent.hit("outside-pack", other_pack, true);
    silent.write(&outside, "2");
    let hits = valid
        .iter()
        .cloned()
        .chain([short, corrupt, missing, directory, outside])
        .collect();
    let (games, user, id) = lobby(hits, pack, 1).await;
    let game = start(&games, &id, &user)
        .await
        .expect("exact-length PVC files are playable even with a false downloaded flag");
    let dealt: HashSet<_> = game
        .players
        .iter()
        .flat_map(|p| &p.hits)
        .map(|h| h.id)
        .collect();
    assert_eq!(dealt.len(), 2);
    let current = game.hits_remaining.front().unwrap();
    assert!(!dealt.contains(&current.id));
    assert!(valid.iter().any(|h| h.id == current.id));
    assert_eq!(
        games.room(&id).await.get_hit(None, None, None).unwrap().0,
        current.file()
    );
    assert!(
        game.players
            .iter()
            .flat_map(|p| &p.hits)
            .all(|h| valid.contains(h))
    );
}

fn four_silent_hits(silence: &Silence, pack: Uuid) -> Vec<Hit> {
    let hits: Vec<_> = (0..4)
        .map(|index| silence.hit(&format!("silent-{index}"), pack, true))
        .collect();
    silence.write(&hits[0], "1.000");
    for hit in &hits[1..] {
        fs::copy(hits[0].file(), hit.file()).unwrap();
    }
    hits
}

#[rocket::async_test]
async fn rematch_remembers_reveals_after_the_current_game_recycles() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let hits = four_silent_hits(&silence, pack);
    let (games, host, id) = lobby(hits.clone(), pack, 1).await;
    let first = start(&games, &id, &host).await.unwrap();
    let turn = first.players.iter().find(|p| p.turn_player).unwrap().id;
    let (_, first_skip) = games.room(&id).await.skip(&host, Some(turn)).unwrap();
    let (recycled, _) = games.room(&id).await.skip(&host, Some(turn)).unwrap();
    assert_eq!(recycled.hits_remaining.front(), Some(&first_skip));
    games.room(&id).await.stop(Some(&host)).unwrap();

    let plan = games.room(&id).await.prepare_start(&host).unwrap();
    assert!(plan.fresh.is_empty(), "all four titles were exposed");
    let ready = plan.verify().unwrap();
    let rematch = games.room(&id).await.commit_start(ready).unwrap();
    assert_eq!(rematch.state, GameState::Guessing);
    assert!(
        rematch
            .players
            .iter()
            .all(|p| p.hits.len() == 1 && p.tokens == 3)
    );

    let other = games.add(&host, GameMode::Local, "Host", None, |_| {});
    let mut room = games.room(&other.id).await;
    room.join(&host, JoiningPlayer::Local("Guest")).unwrap();
    let plan = room.prepare_start(&host).unwrap();
    assert_eq!(plan.fresh.len(), hits.len());
    assert!(plan.remembered.is_empty());
}

#[rocket::async_test]
async fn rematch_deals_hidden_tracks_first_then_plays_seen_tracks() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let first = start(&games, &id, &host).await.unwrap();
    let hidden_ids: HashSet<_> = first.hits_remaining.iter().map(|hit| hit.id).collect();
    let seen_ids: HashSet<_> = first
        .players
        .iter()
        .flat_map(|p| &p.hits)
        .map(|h| h.id)
        .collect();
    games.room(&id).await.stop(Some(&host)).unwrap();

    let replay = start(&games, &id, &host).await.unwrap();
    let opening_ids: HashSet<_> = replay
        .players
        .iter()
        .flat_map(|p| &p.hits)
        .map(|h| h.id)
        .collect();
    assert_eq!(opening_ids, hidden_ids);
    let remaining_ids: HashSet<_> = replay.hits_remaining.iter().map(|hit| hit.id).collect();
    assert_eq!(
        remaining_ids, seen_ids,
        "both fallback tracks should be in play"
    );

    let turn = replay.players.iter().find(|p| p.turn_player).unwrap().id;
    let (next, skipped) = games.room(&id).await.skip(&host, Some(turn)).unwrap();
    let now_playing = next.hits_remaining.front().unwrap().id;
    assert!(seen_ids.contains(&now_playing));
    assert_ne!(now_playing, skipped.id);
}

#[rocket::async_test]
async fn solo_guest_practice_rejects_an_empty_catalog_without_registering_a_room() {
    use crate::{guest_onboarding_tests, services::ServiceStore};
    use rocket::http::Status;
    use serde_json::json;

    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let games = client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .game_service();
    let response = client
        .post("/api/games")
        .json(&json!({"mode": "Solo", "player_name": "Practice Guest"}))
        .dispatch()
        .await;
    assert_eq!(response.status(), Status::Conflict);
    assert!(
        response
            .into_string()
            .await
            .unwrap()
            .contains("enough playable hits")
    );
    assert!(games.rooms.lock().is_empty());
}

#[rocket::async_test]
async fn solo_guest_practice_is_private_and_plays_through_to_a_new_run() {
    use crate::{GlobalEvent, games::GameEvent, guest_onboarding_tests, services::ServiceStore};
    use rocket::{http::Status, tokio::sync::broadcast::Sender};
    use serde_json::{Value, json};

    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let mut hits = four_silent_hits(&silence, pack);
    for i in 4..6 {
        let hit = silence.hit(&format!("silent-{i}"), pack, true);
        fs::copy(hits[0].file(), hit.file()).unwrap();
        hits.push(hit);
    }
    let (games, _, _) = lobby(hits, pack, 1).await;
    client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .data
        .lock()
        .game_service = Some(Arc::clone(&games));
    let mut global = client
        .rocket()
        .state::<Sender<GlobalEvent>>()
        .unwrap()
        .subscribe();
    let mut events = client
        .rocket()
        .state::<Sender<GameEvent>>()
        .unwrap()
        .subscribe();
    let create = client.post("/api/games").json(&json!({
        "mode": "Solo", "player_name": "  Practice Guest  ", "settings": {"goal": 3, "hit_duration": 1}
    })).dispatch().await;
    assert_eq!(create.status(), Status::Created);
    let mut game: Value = create.into_json().await.unwrap();
    let room = format!("/api/games/{}", game["id"].as_str().unwrap());
    assert_eq!(game["mode"], "Solo");
    assert_eq!(game["state"], "Guessing");
    assert_eq!(game["players"].as_array().unwrap().len(), 1);
    assert_eq!(game["players"][0]["name"], "Practice Guest");
    assert_eq!(game["players"][0]["hits"].as_array().unwrap().len(), 1);
    assert!(game["hit"].is_null());
    let list: Value = client
        .get("/api/games")
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert_eq!(list["games"], json!([]));
    assert!(global.try_recv().is_err());
    assert_eq!(
        client
            .get(format!("{room}/events"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );

    let other = guest_onboarding_tests::client().await;
    other
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .data
        .lock()
        .game_service = Some(Arc::clone(&games));
    let clip = game["clip_id"].as_str().unwrap().to_string();
    let audio = format!("{room}/hit?clip_id={clip}");
    for url in [&room, &format!("{room}/events"), &audio] {
        assert_eq!(other.get(url).dispatch().await.status(), Status::NotFound);
    }
    guest_onboarding_tests::guest(&other).await;
    assert_eq!(other.get(&room).dispatch().await.status(), Status::NotFound);
    assert_eq!(
        other
            .get(format!("{room}/events"))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    assert_eq!(
        other.get(&audio).dispatch().await.status(),
        Status::NotFound
    );
    let opening_id = game["players"][0]["hits"][0]["id"].as_str().unwrap();
    assert_eq!(
        other
            .get(format!("{room}/hit/{opening_id}"))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    assert_eq!(
        other
            .patch(format!("{room}/join"))
            .json(&json!({"player_name": "Other"}))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    assert!(
        !other
            .post(format!("{room}/guess"))
            .json(&json!({"id": 1, "clip_id": clip}))
            .dispatch()
            .await
            .status()
            .class()
            .is_success()
    );
    assert!(events.try_recv().is_err());
    assert!(
        client
            .get(&audio)
            .dispatch()
            .await
            .into_bytes()
            .await
            .unwrap()
            .len()
            > 0
    );

    for round in 1..=2 {
        let slot = game["players"][0]["slots"][0]["id"].clone();
        assert_eq!(
            client
                .post(format!("{room}/guess"))
                .json(&json!({
                    "id": slot, "clip_id": game["clip_id"]
                }))
                .dispatch()
                .await
                .status(),
            Status::Ok
        );
        assert_eq!(events.try_recv().unwrap().event, "guess");
        let changed = events.try_recv().unwrap();
        assert_eq!(changed.event, "change_state");
        assert_eq!(changed.hit.unwrap().year, 2000);
        assert_eq!(
            changed.state,
            Some(if round == 1 {
                GameState::Confirming
            } else {
                GameState::Open
            })
        );
        if round == 1 {
            let revealed: Value = client
                .get(&room)
                .dispatch()
                .await
                .into_json()
                .await
                .unwrap();
            assert_eq!(revealed["hit"]["year"], 2000);
            assert_eq!(revealed["players"][0]["hits"].as_array().unwrap().len(), 2);
            assert_eq!(
                client
                    .post(format!("{room}/confirm"))
                    .json(&json!({"confirm": true}))
                    .dispatch()
                    .await
                    .status(),
                Status::Ok
            );
            assert_eq!(events.try_recv().unwrap().state, Some(GameState::Guessing));
            game = client
                .get(&room)
                .dispatch()
                .await
                .into_json()
                .await
                .unwrap();
            assert_eq!(game["players"][0]["tokens"], 2);
            assert_ne!(game["clip_id"], clip);
            assert!(game["hit"].is_null());
        } else {
            assert_eq!(changed.winner.unwrap().hits.len(), 3);
        }
    }

    assert_eq!(
        other
            .patch(format!("{room}/join"))
            .json(&json!({"player_name": "Other"}))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    assert_eq!(
        client
            .patch(format!("{room}/join/Other"))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    assert!(
        !other
            .patch(format!("{room}/start"))
            .dispatch()
            .await
            .status()
            .class()
            .is_success()
    );
    assert_eq!(
        client
            .patch(format!("{room}/start"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    assert_eq!(events.try_recv().unwrap().state, Some(GameState::Guessing));
    assert_eq!(
        client
            .patch(format!("{room}/leave"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    assert_eq!(
        client.get(&room).dispatch().await.status(),
        Status::NotFound
    );
    assert!(global.try_recv().is_err());
}

#[rocket::async_test]
async fn multiplayer_modes_still_reject_a_single_player_even_with_playable_audio() {
    use crate::{guest_onboarding_tests, services::ServiceStore};
    use rocket::http::Status;
    use serde_json::{Value, json};

    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, _, _) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .data
        .lock()
        .game_service = Some(games);
    for mode in ["Local", "Private", "Public"] {
        let response = client.post("/api/games")
            .json(&json!({"mode": mode, "player_name": "Host", "settings": {"goal": 2, "hit_duration": 1}}))
            .dispatch().await;
        assert_eq!(response.status(), Status::Created);
        let game: Value = response.into_json().await.unwrap();
        assert_eq!(game["state"], "Open");
        let room = format!("/api/games/{}", game["id"].as_str().unwrap());
        let rejected = client.patch(format!("{room}/start")).dispatch().await;
        assert_eq!(rejected.status(), Status::Conflict);
        assert!(
            rejected
                .into_string()
                .await
                .unwrap()
                .contains("at least two players")
        );
    }
}

#[rocket::async_test]
async fn guesses_with_a_stale_clip_id_are_rejected_without_scoring() {
    use crate::{guest_onboarding_tests, services::ServiceStore};
    use rocket::http::Status;
    use serde_json::json;

    let client = guest_onboarding_tests::client().await;
    let session = guest_onboarding_tests::guest(&client).await;
    let user_id = Uuid::parse_str(session["id"].as_str().unwrap()).unwrap();
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .data
        .lock()
        .game_service = Some(Arc::clone(&games));
    start(&games, &id, &host).await.unwrap();
    let mut room = games.room(&id).await;
    let game = room.room.as_mut().unwrap().1.game.as_mut().unwrap();
    game.mode = GameMode::Public;
    let turn = game.players.iter_mut().find(|p| p.turn_player).unwrap();
    turn.id = user_id;
    turn.r#virtual = false;
    let slot = turn.slots[0].id;
    let before = game.clone();
    drop(room);

    assert_eq!(
        client
            .post(format!("/api/games/{id}/guess"))
            .json(&json!({"id": slot, "clip_id": Uuid::new_v4()}))
            .dispatch()
            .await
            .status(),
        Status::Conflict
    );
    assert_eq!(games.room(&id).await.get(None).unwrap(), &before);
}

#[rocket::async_test]
async fn playback_replacement_cannot_be_used_by_members_or_replayed() {
    use crate::{games::GameEvent, guest_onboarding_tests, services::ServiceStore};
    use rocket::{http::Status, tokio::sync::broadcast::Sender};
    use serde_json::{Value, json};

    let client = guest_onboarding_tests::client().await;
    let session = guest_onboarding_tests::guest(&client).await;
    let session_id = Uuid::parse_str(session["id"].as_str().unwrap()).unwrap();
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .data
        .lock()
        .game_service = Some(Arc::clone(&games));
    let mut events = client
        .rocket()
        .state::<Sender<GameEvent>>()
        .unwrap()
        .subscribe();
    start(&games, &id, &host).await.unwrap();
    let snapshot = || async { games.room(&id).await.get(Some(&host)).unwrap().clone() };
    let replace_url = format!("/api/games/{id}/replace-clip");
    let replace = |clip: &str| {
        client
            .post(&replace_url)
            .json(&json!({"clip_id": clip}))
            .dispatch()
    };
    let authorize = async |creator| {
        let mut room = games.room(&id).await;
        let game = room.room.as_mut().unwrap().1.game.as_mut().unwrap();
        game.mode = GameMode::Public;
        let player = game
            .players
            .iter_mut()
            .find(|p| p.creator == creator)
            .unwrap();
        player.id = session_id;
        player.r#virtual = false;
        if creator {
            game.players.iter_mut().find(|p| !p.creator).unwrap().id = Uuid::new_v4();
        }
    };
    authorize(false).await;
    let before = snapshot().await;
    assert_eq!(
        replace(&Uuid::new_v4().to_string()).await.status(),
        Status::Forbidden
    );
    assert_eq!(snapshot().await, before);
    assert!(events.try_recv().is_err());

    authorize(true).await;
    let before = games.room(&id).await.get(None).unwrap().clone();
    let current = before.hits_remaining.front().unwrap();
    let candidate = before.hits_remaining.back().unwrap();
    let room_url = format!("/api/games/{id}");
    let payload: Value = client
        .get(&room_url)
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    let clip = payload["clip_id"].as_str().unwrap();
    assert_ne!(clip, current.id.to_string());
    assert!(!payload.to_string().contains(&current.title));
    assert!(!payload.to_string().contains(&candidate.title));

    // A forged stale ID, a recorded guess, and an unavailable replacement all
    // leave the entire room unchanged and publish no events.
    assert_eq!(
        replace(&Uuid::new_v4().to_string()).await.status(),
        Status::Conflict
    );
    for (state, has_guess) in [
        (GameState::Intercepting, false),
        (GameState::Guessing, true),
        (GameState::Guessing, false),
    ] {
        let mut room = games.room(&id).await;
        let game = room.room.as_mut().unwrap().1.game.as_mut().unwrap();
        game.state = state;
        game.players[0].guess = has_guess.then(|| game.players[0].slots[0].clone());

        let unchanged = game.clone();
        drop(room);
        fs::remove_file(candidate.file()).ok();
        let status = if state == GameState::Guessing && !has_guess {
            Status::UnprocessableEntity
        } else {
            Status::Conflict
        };
        assert_eq!(replace(clip).await.status(), status);
        assert_eq!(games.room(&id).await.get(None).unwrap(), &unchanged);
        assert!(events.try_recv().is_err());
    }

    silence.write(candidate, "1.000");
    // The host may recover a browser-local failure even if the current file
    // still validates on the server. Racing requests can only swap it once.
    let (first, second) = rocket::tokio::join!(replace(clip), replace(clip));
    let (success, conflict) = if first.status() == Status::Ok {
        (first, second)
    } else {
        (second, first)
    };
    assert_eq!(success.status(), Status::Ok);
    assert_eq!(conflict.status(), Status::Conflict);
    let response: Value = success.into_json().await.unwrap();
    let event = events.try_recv().unwrap();
    assert_eq!(event.event, "replace_clip");
    let event = serde_json::to_value(event).unwrap();
    assert_eq!(event, response);
    assert_ne!(event["clip_id"], clip);
    assert_eq!(event.as_object().unwrap().len(), 1);
    assert!(events.try_recv().is_err());
    let after = games.room(&id).await.get(None).unwrap().clone();
    assert_eq!(after.players, before.players);
    assert_eq!(after.state, GameState::Guessing);
    assert!(after.hit.is_none());
    assert_eq!(after.hits_remaining.front(), Some(candidate));
    let stale_audio = format!("{room_url}/hit?clip_id={clip}");
    assert_eq!(
        client.get(stale_audio).dispatch().await.status(),
        Status::Conflict
    );
    let audio = format!(
        "{room_url}/hit?clip_id={}",
        event["clip_id"].as_str().unwrap()
    );
    assert_eq!(client.get(audio).dispatch().await.status(), Status::Ok);

    let turn = after.players.iter().find(|p| p.turn_player).unwrap();
    if !turn.creator {
        let mut room = games.room(&id).await;
        let game = room.room.as_mut().unwrap().1.game.as_mut().unwrap();
        game.players.iter_mut().for_each(|p| {
            p.id = if p.turn_player {
                session_id
            } else {
                Uuid::new_v4()
            };
        });
    }
    let before_guess = games.room(&id).await.get(None).unwrap().clone();
    assert_eq!(
        client
            .post(format!("{room_url}/guess"))
            .json(&json!({"id": turn.slots[0].id, "clip_id": clip}))
            .dispatch()
            .await
            .status(),
        Status::Conflict
    );
    assert_eq!(games.room(&id).await.get(None).unwrap(), &before_guess);
    assert!(events.try_recv().is_err());
}

async fn enter_confirmation(games: &Arc<GameService>, host: &User, id: &str) -> Game {
    // Keep this four-hit fixture from winning when the first guess is scored.
    games
        .room(id)
        .await
        .room
        .as_mut()
        .unwrap()
        .1
        .game
        .as_mut()
        .unwrap()
        .goal = 3;
    let game = games.room(id).await.get(Some(host)).cloned().unwrap();
    let turn = game.players.iter().find(|p| p.turn_player).unwrap();
    let other = game.players.iter().find(|p| !p.turn_player).unwrap();
    games
        .room(id)
        .await
        .guess(host, Some(turn.slots[0].id), Some(turn.id), None)
        .unwrap();
    let confirming = games
        .room(id)
        .await
        .guess(host, None, Some(other.id), None)
        .unwrap();
    assert_eq!(confirming.state, GameState::Confirming);
    confirming
}

#[rocket::async_test]
async fn confirmation_with_no_playable_next_hit_preserves_the_round() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let game = start(&games, &id, &host).await.unwrap();
    let next = game.hits_remaining.back().unwrap();
    let before = enter_confirmation(&games, &host, &id).await;
    fs::remove_file(next.file()).unwrap();
    let error = games.room(&id).await.confirm(&host, true).unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert!(error.message.contains("playable"));
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );

    silence.write(next, "1.000");
    let after = games.room(&id).await.confirm(&host, true).unwrap();
    assert_eq!(after.state, GameState::Guessing);
    assert!(after.hit.is_none());
    assert_eq!(after.hits_remaining.front(), Some(next));
}

#[rocket::async_test]
async fn paid_skip_does_not_charge_for_an_unplayable_replacement() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let before = start(&games, &id, &host).await.unwrap();
    let turn = before.players.iter().find(|p| p.turn_player).unwrap();
    let next = before.hits_remaining.back().unwrap();
    silence.write(next, "0.999");
    let error = games
        .room(&id)
        .await
        .skip(&host, Some(turn.id))
        .unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );

    silence.write(next, "1.000");
    let (after, skipped) = games.room(&id).await.skip(&host, Some(turn.id)).unwrap();
    assert_eq!(Some(&skipped), before.hits_remaining.front());
    assert_eq!(after.hits_remaining.front(), Some(next));
    assert_eq!(
        after
            .players
            .iter()
            .find(|p| p.id == turn.id)
            .unwrap()
            .tokens,
        turn.tokens - 1
    );
}

#[rocket::async_test]
async fn paid_claim_does_not_charge_for_an_unplayable_card() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let before = start(&games, &id, &host).await.unwrap();
    let next = before.hits_remaining.back().unwrap();
    fs::remove_file(next.file()).unwrap();
    let error = games.room(&id).await.claim(&host, None).unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );

    silence.write(next, "1.000");
    let (after, claimed) = games.room(&id).await.claim(&host, None).unwrap();
    assert_eq!(&claimed, next);
    assert_eq!(after.hits_remaining.front(), before.hits_remaining.front());
    let owner = after.players.iter().find(|p| p.id == host.id).unwrap();
    assert!(owner.hits.contains(next));
    assert_eq!(owner.tokens, 0);
}

#[cfg(unix)]
#[rocket::async_test]
async fn current_audio_rejects_replacement_with_same_length_and_mtime() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let game = start(&games, &id, &host).await.unwrap();
    let (path, _) = games.room(&id).await.get_hit(None, None, None).unwrap();
    let metadata = fs::metadata(&path).unwrap();
    let temporary = silence.0.join("replacement");
    fs::write(&temporary, vec![0_u8; metadata.len() as usize]).unwrap();
    fs::File::open(&temporary)
        .unwrap()
        .set_times(fs::FileTimes::new().set_modified(metadata.modified().unwrap()))
        .unwrap();
    fs::rename(temporary, &path).unwrap();
    assert_eq!(
        fs::metadata(&path).unwrap().modified().unwrap(),
        metadata.modified().unwrap()
    );
    assert_eq!(fs::metadata(&path).unwrap().len(), metadata.len());

    let error = games.room(&id).await.get_hit(None, None, None).unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        game
    );
}

#[rocket::async_test]
async fn current_audio_cannot_be_guessed_after_it_disappears() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let game = start(&games, &id, &host).await.unwrap();
    let turn = game.players.iter().find(|p| p.turn_player).unwrap();
    fs::remove_file(game.hits_remaining.front().unwrap().file()).unwrap();

    assert_eq!(
        games
            .room(&id)
            .await
            .get_hit(None, None, None)
            .unwrap_err()
            .http_status_code,
        404
    );
    let error = games
        .room(&id)
        .await
        .guess(&host, Some(turn.slots[0].id), Some(turn.id), None)
        .unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        game
    );
    assert_eq!(
        games.room(&id).await.stop(Some(&host)).unwrap().state,
        GameState::Open
    );
}

async fn reject_interception_with_missing_audio(intercept: bool) {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let mut hits = four_silent_hits(&silence, pack);
    // Leave enough playable audio to restart without restoring the missing file.
    let spare = silence.hit("restart-spare", pack, true);
    fs::copy(hits[0].file(), spare.file()).unwrap();
    hits.push(spare);
    let (games, host, id) = lobby(hits, pack, 1).await;
    let started = start(&games, &id, &host).await.unwrap();
    let turn = started.players.iter().find(|p| p.turn_player).unwrap();
    let before = games
        .room(&id)
        .await
        .guess(&host, Some(turn.slots[0].id), Some(turn.id), None)
        .unwrap();
    assert_eq!(before.state, GameState::Intercepting);
    let interceptor = before
        .players
        .iter()
        .find(|p| p.state == PlayerState::Intercepting)
        .unwrap();
    assert!(interceptor.tokens > 0);
    let missing = before.hits_remaining.front().unwrap();
    fs::remove_file(missing.file()).unwrap();
    assert_eq!(
        games
            .room(&id)
            .await
            .get_hit(None, None, None)
            .unwrap_err()
            .http_status_code,
        404
    );

    let slot = intercept.then_some(turn.slots[1].id);
    let error = games
        .room(&id)
        .await
        .guess(&host, slot, Some(interceptor.id), None)
        .expect_err("an intercept or opt-out must not resolve an unplayable round");
    assert_eq!(error.http_status_code, 409);
    assert!(error.message.contains("stop and restart"));
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );

    if intercept {
        assert_eq!(
            games.room(&id).await.stop(Some(&host)).unwrap().state,
            GameState::Open
        );
        let restarted = start(&games, &id, &host).await.unwrap();
        assert_eq!(restarted.state, GameState::Guessing);
        assert_ne!(restarted.hits_remaining.front(), Some(missing));
        assert!(games.room(&id).await.get_hit(None, None, None).is_ok());
    } else {
        silence.write(missing, "1.000");
        let resumed = games
            .room(&id)
            .await
            .guess(&host, None, Some(interceptor.id), None)
            .unwrap();
        assert_eq!(resumed.state, GameState::Confirming);
        assert_eq!(resumed.hit.as_ref(), Some(missing));
        let opted_out = resumed
            .players
            .iter()
            .find(|p| p.id == interceptor.id)
            .unwrap();
        assert_eq!(opted_out.tokens, interceptor.tokens);
    }
}

#[rocket::async_test]
async fn missing_round_audio_rejects_an_intercept_without_spending_or_scoring() {
    reject_interception_with_missing_audio(true).await;
}

#[rocket::async_test]
async fn missing_round_audio_rejects_an_intercept_opt_out_without_scoring() {
    reject_interception_with_missing_audio(false).await;
}

async fn three_player_fixture(silence: &Silence) -> (Arc<GameService>, User, String, Uuid) {
    let pack = Uuid::new_v4();
    let mut hits = four_silent_hits(silence, pack);
    for name in ["extra-one", "extra-two"] {
        let hit = silence.hit(name, pack, true);
        fs::copy(hits[0].file(), hit.file()).unwrap();
        hits.push(hit);
    }
    let (games, host, id) = lobby(hits, pack, 1).await;
    let guest = games
        .room(&id)
        .await
        .join(&host, JoiningPlayer::Local("Departing guest"))
        .unwrap();
    (games, host, id, guest.id)
}

#[rocket::async_test]
async fn leave_reopens_the_room_if_no_playable_round_remains() {
    let silence = Silence::new();
    let (games, host, id, departing) = three_player_fixture(&silence).await;
    let game = start(&games, &id, &host).await.unwrap();
    for candidate in game.hits_remaining.iter().skip(1) {
        fs::remove_file(candidate.file()).unwrap();
    }

    games.room(&id).await.leave(&host, Some(departing)).unwrap();
    let after = games.room(&id).await.get(Some(&host)).cloned().unwrap();
    assert_eq!(after.state, GameState::Open);
    assert_eq!(after.players.len(), 2);
    assert!(after.hits_remaining.is_empty());
    assert!(
        after
            .players
            .iter()
            .all(|p| p.hits.is_empty() && p.tokens == 0)
    );
}

#[rocket::async_test]
async fn leave_uses_a_playable_recycled_hit_when_the_fresh_tail_disappears() {
    let silence = Silence::new();
    let (games, host, id, departing) = three_player_fixture(&silence).await;
    let game = start(&games, &id, &host).await.unwrap();
    let turn = game.players.iter().find(|p| p.turn_player).unwrap();
    let (game, recycled) = games.room(&id).await.skip(&host, Some(turn.id)).unwrap();
    for candidate in game.hits_remaining.iter().skip(1) {
        fs::remove_file(candidate.file()).unwrap();
    }

    games.room(&id).await.leave(&host, Some(departing)).unwrap();
    let after = games.room(&id).await.get(Some(&host)).cloned().unwrap();
    assert_eq!(after.state, GameState::Guessing);
    assert_eq!(after.hits_remaining.front(), Some(&recycled));
    assert_eq!(
        games.room(&id).await.get_hit(None, None, None).unwrap().0,
        recycled.file()
    );
    assert_eq!(after.players.iter().filter(|p| p.turn_player).count(), 1);
}

#[rocket::async_test]
async fn longer_duration_rechecks_remembered_hits_and_rejects_truncated_mp3() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let mut hits = four_silent_hits(&silence, pack);
    let truncated = silence.hit("truncated-while-writing", pack, true);
    silence.write(&truncated, "4.000");
    let file = fs::OpenOptions::new()
        .write(true)
        .open(truncated.file())
        .unwrap();
    file.set_len(file.metadata().unwrap().len() / 2 + 19)
        .unwrap();
    hits.push(truncated.clone());
    let (games, host, id) = lobby(hits, pack, 1).await;

    assert!(games.audio.playable(&truncated.file(), 1).is_none());
    start(&games, &id, &host).await.unwrap();
    games.room(&id).await.stop(Some(&host)).unwrap();
    let settings = GameSettingsPayload {
        hit_duration: Some(2),
        goal: None,
        start_tokens: None,
        packs: None,
    };
    let before = games.room(&id).await.update(&host, &settings).unwrap();
    let error = start(&games, &id, &host).await.unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert!(error.message.contains("0 hits have at least 2 seconds"));
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );
}

#[rocket::async_test]
async fn a_fresh_pool_too_small_to_deal_can_use_playable_remembered_hits() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let first = start(&games, &id, &host).await.unwrap();
    let turn = first.players.iter().find(|p| p.turn_player).unwrap();
    let (skipped, _) = games.room(&id).await.skip(&host, Some(turn.id)).unwrap();
    assert_eq!(skipped.remembered_hits.len(), 3);
    games.room(&id).await.stop(Some(&host)).unwrap();

    let restarted = start(&games, &id, &host).await.unwrap();
    let ids: HashSet<_> = restarted
        .players
        .iter()
        .flat_map(|p| &p.hits)
        .chain(restarted.hits_remaining.front())
        .map(|hit| hit.id)
        .collect();
    assert_eq!(ids.len(), 3);
    assert_eq!(restarted.state, GameState::Guessing);
}

#[rocket::async_test]
async fn an_empty_catalog_leaves_the_room_open() {
    let (games, host, id) = lobby(vec![], Uuid::new_v4(), 1).await;
    let before = games.room(&id).await.get(Some(&host)).cloned().unwrap();
    let error = start(&games, &id, &host).await.unwrap_err();
    assert_eq!(error.http_status_code, 409);
    assert!(error.message.contains("0 hits have at least 1 seconds"));
    assert_eq!(
        games.room(&id).await.get(Some(&host)).cloned().unwrap(),
        before
    );
}

#[test]
fn a_blocked_round_probe_does_not_block_another_room_or_shared_services() {
    rocket::tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()
        .unwrap()
        .block_on(blocked_probe_test());
}

async fn blocked_probe_test() {
    use crate::{
        games::{GameEvent, GamePayload},
        routes::games::{get_game, skip_hit, stop_game},
        services::ServiceStore,
        users::UserAuthenticator,
    };
    use rocket::{
        State,
        tokio::{
            self,
            sync::{broadcast, mpsc},
            time::timeout,
        },
    };
    use std::{sync::mpsc as blocking_channel, time::Duration};
    const WATCHDOG: Duration = Duration::from_secs(5);

    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (mut games, host, a) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let b = games.add(&host, GameMode::Local, "Host B", None, |_| {}).id;
    games
        .room(&b)
        .await
        .join(&host, JoiningPlayer::Local("Guest B"))
        .unwrap();
    let settings = GameSettingsPayload {
        hit_duration: Some(1),
        start_tokens: Some(3),
        goal: Some(1),
        packs: None,
    };
    games.room(&b).await.update(&host, &settings).unwrap();
    let game_b = start(&games, &b, &host).await.unwrap();
    let game_a = start(&games, &a, &host).await.unwrap();
    let turn = game_a.players.iter().find(|p| p.turn_player).unwrap().id;
    let next = game_a.hits_remaining.back().unwrap();
    silence.write(next, "1.000"); // Invalidate the duration cached during start.
    let probe_path = next.file();
    let spare = silence.hit("cold-cache-probe", pack, true);
    fs::copy(&probe_path, spare.file()).unwrap();
    let (probing, mut entered) = mpsc::unbounded_channel();
    let (release, resume) = blocking_channel::channel();
    let resume = Arc::new(Mutex::new(resume));
    Arc::get_mut(&mut Arc::get_mut(&mut games).unwrap().audio)
        .unwrap()
        .source = Some(Box::new(move |path, file| {
        if path != probe_path {
            return Box::new(file);
        }
        let resume = Arc::clone(&resume);
        let probing = probing.clone();
        Box::new(ReadHook {
            file,
            before_first_read: Some(move || {
                probing.send(()).unwrap();
                resume.lock().recv_timeout(WATCHDOG * 3).unwrap();
                Ok(())
            }),
        })
    }));

    let audio = Arc::clone(&games.audio);
    let hits = games.hit_service.clone();
    let store = ServiceStore::default();
    store.data.lock().game_service = Some(Arc::clone(&games));
    store.data.lock().hit_service = Some(hits.clone());
    let (queue, mut events) = broadcast::channel::<GameEvent>(8);
    let app = Arc::new(rocket::build().manage(store).manage(queue));
    let host_a = host.clone();
    let room_a = a.clone();
    let other_request = Arc::clone(&app);
    let skip = tokio::spawn(async move {
        skip_hit(
            &room_a,
            PathBuf::from(turn.to_string()),
            UserAuthenticator(host_a),
            State::get(&*other_request).unwrap(),
            State::get(&*other_request).unwrap(),
        )
        .await
    });
    timeout(WATCHDOG, entered.recv())
        .await
        .unwrap()
        .expect("room A entered its cold filesystem read");
    let outcome = timeout(WATCHDOG, async {
        let store = State::get(&*app).unwrap();
        let queue = State::get(&*app).unwrap();
        let before = get_game(&b, Some(UserAuthenticator(host.clone())), store)
            .await
            .unwrap()
            .into_inner();
        stop_game(&b, UserAuthenticator(host.clone()), store, queue)
            .await
            .unwrap();
        let stopped = get_game(&b, Some(UserAuthenticator(host.clone())), store)
            .await
            .unwrap()
            .into_inner();
        let change = events.try_recv().unwrap();
        let (playable, packs) = tokio::task::spawn_blocking(move || {
            (
                audio.playable(&spare.file(), 1).is_some(),
                hits.lock().get_packs().len(),
            )
        })
        .await
        .unwrap();
        (before, stopped, change, playable, packs)
    })
    .await;
    // Release before reporting a failure so the worker always finishes.
    release.send(()).unwrap();
    skip.await.unwrap().unwrap();
    assert_eq!(
        games
            .room(&a)
            .await
            .get(Some(&host))
            .unwrap()
            .hits_remaining
            .front(),
        Some(next)
    );
    let (read, stop, change, playable, packs) =
        outcome.expect("room B or a shared service waited on room A's blocked audio read");
    assert_eq!(read, GamePayload::from(&game_b));
    assert_eq!(stop.state, GameState::Open);
    assert_eq!(change.game_id, b);
    assert_eq!(change.event, "change_state");
    assert_eq!(change.state, Some(GameState::Open));
    let skipped = events.try_recv().unwrap();
    assert_eq!(skipped.game_id, a);
    assert_eq!(skipped.event, "skip");
    assert!(playable);
    assert_eq!(packs, 1);
}

#[rocket::async_test]
async fn an_existing_room_waiter_cannot_mutate_or_remove_a_replacement_room() {
    use std::task::Poll;

    let (games, host, id) = lobby(vec![], Uuid::new_v4(), 1).await;
    let mut removing = games.room(&id).await;
    let mut waiter = std::pin::pin!(games.room(&id));
    assert!(matches!(rocket::futures::poll!(&mut waiter), Poll::Pending));
    removing.leave(&host, None).unwrap();
    assert!(removing.get(Some(&host)).is_none());
    drop(removing);
    assert!(!games.rooms.lock().contains_key(&id));

    let replacement_id = games
        .add(&host, GameMode::Local, "Replacement", None, |_| {})
        .id;
    let replacement = {
        let mut rooms = games.rooms.lock();
        let replacement = rooms.remove(&replacement_id).unwrap();
        replacement.try_lock().unwrap().game.as_mut().unwrap().id = id.clone();
        rooms.insert(id.clone(), replacement.clone());
        replacement
    };
    let mut old_room = waiter.await;
    assert_eq!(
        old_room
            .join(&host, JoiningPlayer::Local("Stale join"))
            .unwrap_err()
            .http_status_code,
        404
    );
    drop(old_room);
    assert!(Arc::ptr_eq(
        games.rooms.lock().get(&id).unwrap(),
        &replacement
    ));
    assert_eq!(
        games
            .room(&id)
            .await
            .get(Some(&host))
            .unwrap()
            .players
            .len(),
        1
    );
}

#[rocket::async_test]
async fn room_event_stream_closes_when_its_id_is_reused_by_solo() {
    use crate::{
        games::GameEvent, guest_onboarding_tests, routes::games, services::ServiceStore,
        users::UserAuthenticator,
    };
    use rocket::{
        State,
        http::Status,
        serde::json::Json,
        tokio::{
            io::{AsyncBufReadExt, BufReader},
            sync::broadcast::Sender,
            time::timeout,
        },
    };
    use std::time::Duration;

    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let client = guest_onboarding_tests::client().await;
    guest_onboarding_tests::guest(&client).await;
    let store = State::<ServiceStore>::get(client.rocket()).unwrap();
    store.data.lock().game_service = Some(Arc::clone(&games));
    let queue = State::<Sender<GameEvent>>::get(client.rocket()).unwrap();
    let url = format!("/api/games/{id}/events");
    let response = client.get(&url).dispatch().await;
    assert_eq!(response.status(), Status::Ok);
    let mut lines = BufReader::new(response).lines();
    const WATCHDOG: Duration = Duration::from_secs(5);

    games::update_game(
        &id,
        Json(GameSettingsPayload {
            goal: Some(2),
            hit_duration: None,
            start_tokens: None,
            packs: None,
        }),
        UserAuthenticator(host.clone()),
        store,
        queue,
    )
    .await
    .unwrap();
    let event = timeout(WATCHDOG, lines.next_line()).await.unwrap().unwrap();
    assert_eq!(event.as_deref(), Some("event:update"));
    let data = timeout(WATCHDOG, lines.next_line()).await.unwrap().unwrap();
    assert!(data.unwrap().starts_with("data:"));
    let separator = timeout(WATCHDOG, lines.next_line()).await.unwrap().unwrap();
    assert_eq!(separator.as_deref(), Some(""));

    games::leave_game(
        &id,
        std::path::PathBuf::new(),
        UserAuthenticator(host.clone()),
        store,
        queue,
        State::<Sender<crate::GlobalEvent>>::get(client.rocket()).unwrap(),
    )
    .await
    .unwrap();
    assert!(!games.rooms.lock().contains_key(&id));
    let solo = games
        .add_solo(
            host.clone(),
            "Private solo owner".into(),
            Some(GameSettingsPayload {
                goal: Some(1),
                hit_duration: Some(1),
                start_tokens: None,
                packs: None,
            }),
        )
        .await
        .unwrap();
    {
        let mut rooms = games.rooms.lock();
        let replacement = rooms.remove(&solo.id).unwrap();
        replacement.try_lock().unwrap().game.as_mut().unwrap().id = id.clone();
        assert!(rooms.insert(id.clone(), replacement).is_none());
    }
    assert_eq!(client.get(&url).dispatch().await.status(), Status::NotFound);
    games::stop_game(&id, UserAuthenticator(host), store, queue)
        .await
        .unwrap();

    let final_leave = timeout(WATCHDOG, async {
        while let Some(line) = lines.next_line().await.unwrap() {
            if !line.is_empty() && !line.starts_with(':') {
                return Some(line);
            }
        }
        None
    })
    .await
    .unwrap();
    assert_eq!(final_leave.as_deref(), Some("event:leave"));
    let final_data = timeout(WATCHDOG, lines.next_line())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(final_data.starts_with("data:"));
    assert!(final_data.contains("\"room_closed\":true"));
    assert!(!final_data.contains("Private solo owner"));
    let next_event = timeout(WATCHDOG, async {
        // Rocket can interleave keepalive comments between events.
        while let Some(line) = lines.next_line().await.unwrap() {
            if !line.is_empty() && !line.starts_with(':') {
                return Some(line);
            }
        }
        None
    })
    .await
    .unwrap();
    assert_eq!(
        next_event, None,
        "old stream emitted a replacement room event"
    );
}

#[rocket::async_test]
async fn start_plan_cannot_commit_after_lobby_settings_change_and_revert() {
    let silence = Silence::new();
    let pack = Uuid::new_v4();
    let (games, host, id) = lobby(four_silent_hits(&silence, pack), pack, 1).await;
    let before = games.room(&id).await.get(Some(&host)).cloned().unwrap();
    let ready = games
        .room(&id)
        .await
        .prepare_start(&host)
        .unwrap()
        .verify()
        .unwrap();
    let mut room = games.room(&id).await;
    for hit_duration in [2, 1] {
        room.update(
            &host,
            &GameSettingsPayload {
                hit_duration: Some(hit_duration),
                start_tokens: None,
                goal: None,
                packs: None,
            },
        )
        .unwrap();
    }
    assert_eq!(room.get(Some(&host)), Some(&before));
    assert_eq!(room.commit_start(ready).unwrap_err().http_status_code, 409);
    assert_eq!(room.get(Some(&host)), Some(&before));
}
