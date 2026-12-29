use super::*;
use argon2::{Argon2, PasswordHasher, password_hash::SaltString};
use hitster_core::{Permissions, User};
use rocket::{http::Status, local::asynchronous::Client};
use serde_json::{Value, json};
use uuid::Uuid;

pub(crate) async fn client() -> Client {
    let config = Config::figment().merge((
        "databases",
        map!["hitster_config" => map!["url" => "sqlite::memory:"]],
    ));
    // Use the production route table without the catalog import/download fairings.
    let production = rocket_from_config(config.clone());
    let api = production
        .routes()
        .filter(|route| route.uri.path().starts_with("/api/"))
        .cloned()
        .collect::<Vec<_>>();
    Client::tracked(
        rocket::custom(config)
            .attach(HitsterConfig::init())
            .attach(AdHoc::try_on_ignite("SQLx Migrations", run_migrations))
            .mount("/", api)
            .manage(ServiceStore::default())
            .manage(channel::<GameEvent>(16).0)
            .manage(channel::<GlobalEvent>(16).0),
    )
    .await
    .unwrap()
}

pub(crate) async fn guest(client: &Client) -> Value {
    assert_eq!(
        client.get("/api/users/auth").dispatch().await.status(),
        Status::Ok
    );
    serde_json::from_str(client.cookies().get("user").unwrap().value()).unwrap()
}

fn owner() -> User {
    User {
        id: Uuid::new_v4(),
        name: "other-session".into(),
        r#virtual: true,
        permissions: Permissions::default(),
        tokens: vec![],
        password: String::new(),
    }
}

#[rocket::async_test]
async fn creation_uses_room_name_and_keeps_guest_identity_in_all_modes() {
    let client = client().await;
    let session = guest(&client).await;
    for (mode, name) in [
        ("Public", "Astrid"),
        ("Private", "Björk"),
        ("Local", "Chloé"),
    ] {
        let response = client.post("/api/games")
            .json(&json!({"player_name": format!("  {name}  "), "mode": mode, "settings": {"goal": 7}}))
            .dispatch().await;
        assert_eq!(response.status(), Status::Created);
        let game: Value = response.into_json().await.unwrap();
        assert_eq!(game["players"][0]["name"], name);
        assert_eq!(game["players"][0]["id"], session["id"]);
        assert_eq!(game["players"][0]["creator"], true);
        assert_eq!(game["players"][0]["virtual"], false);
        assert_eq!(game["mode"], mode);
        assert_eq!(game["goal"], 7);
    }
    assert_eq!(guest(&client).await, session);
}

#[rocket::async_test]
async fn private_join_publishes_scoped_name_and_keeps_id_for_leave_and_rejoin() {
    let client = client().await;
    let session = guest(&client).await;
    let service = client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .game_service();
    let host = owner();
    let room = service.add(&host, games::GameMode::Private, "Host", None, |_| {});
    assert!(service.get_all(None).await.is_empty());
    let room_url = format!("/api/games/{}", room.id);
    assert_eq!(client.get(&room_url).dispatch().await.status(), Status::Ok);
    let join_url = format!("{room_url}/join");
    let mut events = client
        .rocket()
        .state::<rocket::tokio::sync::broadcast::Sender<GameEvent>>()
        .unwrap()
        .subscribe();
    for name in ["Astrid / #?", "Astrid again"] {
        let response = client
            .patch(&join_url)
            .json(&json!({"player_name": format!("  {name}  ")}))
            .dispatch()
            .await;
        assert_eq!(response.status(), Status::Ok);
        let event = events.try_recv().unwrap();
        let players = event.players.unwrap();
        assert_eq!(event.event, "join");
        assert_eq!(players[0].name, name);
        assert_eq!(players[0].id.to_string(), session["id"].as_str().unwrap());
        assert!(!players[0].creator);
        assert!(!players[0].r#virtual);
        assert_eq!(service.get_all(Some(&host)).await.len(), 1);
        assert_eq!(
            client
                .patch(format!("{room_url}/update"))
                .json(&json!({"goal": 2}))
                .dispatch()
                .await
                .status(),
            Status::Conflict
        );
        assert_eq!(
            client
                .patch(format!("{room_url}/leave"))
                .dispatch()
                .await
                .status(),
            Status::Ok
        );
        assert_eq!(events.try_recv().unwrap().event, "leave");
        assert_eq!(events.try_recv().unwrap().event, "change_state");
    }
    assert_eq!(guest(&client).await, session);
}

#[rocket::async_test]
async fn create_and_join_reject_invalid_names_without_changing_lobbies() {
    let client = client().await;
    guest(&client).await;
    let service = client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .game_service();
    let room = service.add(&owner(), games::GameMode::Public, "Host", None, |_| {});
    let join_url = format!("/api/games/{}/join", room.id);
    for (payload, status) in [
        (json!({}), Status::UnprocessableEntity),
        (json!({"player_name": null}), Status::UnprocessableEntity),
        (json!({"player_name": "　 "}), Status::BadRequest),
        (json!({"player_name": "Ans\u{7f}"}), Status::BadRequest),
        (json!({"player_name": "\tAstrid"}), Status::BadRequest),
        (json!({"player_name": "é".repeat(33)}), Status::BadRequest),
    ] {
        assert_eq!(
            client
                .post("/api/games")
                .json(&payload)
                .dispatch()
                .await
                .status(),
            status
        );
        assert_eq!(
            client
                .patch(&join_url)
                .json(&payload)
                .dispatch()
                .await
                .status(),
            status
        );
    }
    assert!(
        !client
            .patch(&join_url)
            .dispatch()
            .await
            .status()
            .class()
            .is_success()
    );
    assert_eq!(service.get_all(None).await.len(), 1);
    assert_eq!(
        service
            .room(&room.id)
            .await
            .get(None)
            .unwrap()
            .players
            .len(),
        1
    );
    assert_eq!(
        client
            .patch(&join_url)
            .json(&json!({"player_name": "é".repeat(32)}))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
}

#[rocket::async_test]
async fn local_players_still_have_distinct_ids_and_require_the_creator() {
    let client = client().await;
    let session = guest(&client).await;
    let service = client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .game_service();
    let foreign = service.add(&owner(), games::GameMode::Local, "Host", None, |_| {});
    let foreign_url = format!("/api/games/{}/join", foreign.id);
    assert!(
        !client
            .patch(&foreign_url)
            .json(&json!({"player_name": "Intruder"}))
            .dispatch()
            .await
            .status()
            .class()
            .is_success()
    );
    assert!(
        !client
            .patch(format!("{foreign_url}/Intruder"))
            .dispatch()
            .await
            .status()
            .class()
            .is_success()
    );

    let response: Value = client
        .post("/api/games")
        .json(&json!({"player_name": "Host", "mode": "Local"}))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    let id = response["id"].as_str().unwrap();
    assert_eq!(
        client
            .patch(format!("/api/games/{id}/join/Pass-the-device"))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
    let room: Value = client
        .get(format!("/api/games/{id}"))
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert_eq!(room["players"][1]["name"], "Pass-the-device");
    assert_ne!(room["players"][1]["id"], session["id"]);
    assert_eq!(room["players"][1]["virtual"], true);
}

#[rocket::async_test]
async fn signup_is_not_mounted_or_advertised() {
    let client = client().await;
    guest(&client).await;
    assert_eq!(
        client
            .post("/api/users/register")
            .json(&json!({
                "username": "player", "password": "pass", "altcha_token": "unused"
            }))
            .dispatch()
            .await
            .status(),
        Status::NotFound
    );
    let spec: Value = client
        .get("/api/openapi.json")
        .dispatch()
        .await
        .into_json()
        .await
        .unwrap();
    assert!(spec["paths"].get("/users/register").is_none());
    let captcha_status = client.get("/api/altcha").dispatch().await.status();
    assert!(captcha_status == Status::NoContent || captcha_status == Status::Ok);
}

#[rocket::async_test]
async fn only_privileged_accounts_can_log_in_from_database_or_cache() {
    let client = client().await;
    let session = guest(&client).await;
    assert_eq!(session["permissions"]["write_issues"], true);
    assert_eq!(
        client
            .post("/api/hits/packs")
            .json(&json!({"name": "fixture pack"}))
            .dispatch()
            .await
            .status(),
        Status::Unauthorized
    );

    let db = HitsterConfig::fetch(client.rocket()).unwrap();
    let password = "test-password";
    let hash = Argon2::default()
        .hash_password(
            password.as_bytes(),
            &SaltString::encode_b64(b"test-fixture").unwrap(),
        )
        .unwrap()
        .to_string();
    let service = client
        .rocket()
        .state::<ServiceStore>()
        .unwrap()
        .user_service();
    for (name, permissions, cached, expected) in [
        (
            "ordinary-db",
            Permissions::default(),
            false,
            Status::Unauthorized,
        ),
        (
            "ordinary-cached",
            Permissions::default(),
            true,
            Status::Unauthorized,
        ),
        (
            "no-permissions",
            Permissions::empty(),
            false,
            Status::Unauthorized,
        ),
        ("pack-curator", Permissions::WRITE_PACKS, false, Status::Ok),
        ("administrator", Permissions::all(), true, Status::Ok),
    ] {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO users (id, name, password, tokens, permissions) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(id.to_string())
        .bind(name)
        .bind(&hash)
        .bind("[]")
        .bind(permissions.bits())
        .execute(&db.0)
        .await
        .unwrap();
        if cached {
            service.lock().add(User {
                id,
                name: name.into(),
                r#virtual: false,
                permissions,
                password: hash.clone(),
                tokens: vec![],
            });
        }
        assert_eq!(
            client
                .post("/api/users/login")
                .json(&json!({"username": name, "password": password}))
                .dispatch()
                .await
                .status(),
            expected,
            "{name}"
        );
        if expected == Status::Unauthorized {
            assert_eq!(guest(&client).await, session);
        }
    }
    assert_eq!(
        client
            .post("/api/hits/packs")
            .json(&json!({"name": "fixture pack"}))
            .dispatch()
            .await
            .status(),
        Status::Ok
    );
}
