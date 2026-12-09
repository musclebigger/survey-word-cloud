mod common;

use common::{TestServer, answer, client, guest, id, send};
use reqwest::StatusCode;
use serde_json::{Value, json};

fn open_text(prompt: &str, effect: &str) -> Value {
    json!({ "prompt": prompt, "type": "open_text", "effect_id": effect })
}

#[tokio::test]
async fn host_api_requires_login() {
    let server = TestServer::start().await;
    let anonymous = client();
    let (status, body) = send(anonymous.get(server.url("/api/host/events"))).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "host_login_required");
    let (status, body) = send(
        anonymous
            .post(server.url("/api/host/login"))
            .json(&json!({ "password": "wrong" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"], "invalid_credentials");
}

#[tokio::test]
async fn events_list_and_detail() {
    let server = TestServer::start().await;
    let (status, body) = server
        .post("/api/host/events", json!({ "name": "  " }))
        .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::UNPROCESSABLE_ENTITY, Some("invalid_name"))
    );

    let event = server.event().await;
    server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await;
    let (_, events) = server.get("/api/host/events").await;
    assert_eq!(events[0]["id"], event.as_str());
    assert_eq!(events[0]["board_count"], 1);

    let (status, detail) = server.get(&format!("/api/host/events/{event}")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["name"], "Workshop");
    assert_eq!(detail["boards"][0]["status"], "draft");
    assert_eq!(detail["boards"][0]["question_count"], 1);
    assert_eq!(detail["boards"][0]["answer_count"], 0);

    let (status, _) = server
        .get("/api/host/events/00000000-0000-0000-0000-000000000000")
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn any_question_type_can_use_any_effect() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            json!([
                { "prompt": "Pick one", "type": "single_choice", "options": ["A", "B"], "effect_id": "blocks" },
                { "prompt": "Agree?", "type": "true_false", "effect_id": "blocks" },
                open_text("Why?", "bars"),
                { "prompt": "Pick many", "type": "multiple_choice", "options": ["X", "Y"], "effect_id": "a-future-effect" }
            ]),
        )
        .await;
    let effects: Vec<_> = board["questions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|question| question["effect_id"].as_str().unwrap())
        .collect();
    assert_eq!(effects, ["blocks", "blocks", "bars", "a-future-effect"]);
}

#[tokio::test]
async fn board_input_is_validated() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let path = format!("/api/host/events/{event}/boards");
    let question = open_text("Why?", "blocks");
    let cases = [
        (
            json!({ "title": "B", "questions": [open_text("Why?", "Not An Id")] }),
            "invalid_effect",
        ),
        (
            json!({ "title": "B", "questions": [] }),
            "questions_required",
        ),
        (
            json!({ "title": "B", "questions": vec![question.clone(); 5] }),
            "too_many_questions",
        ),
        (
            json!({ "title": "B", "questions": [{ "prompt": "Pick", "type": "single_choice", "options": ["Only"], "effect_id": "bars" }] }),
            "invalid_option_count",
        ),
        (
            json!({ "title": " ", "questions": [question] }),
            "invalid_title",
        ),
    ];
    for (body, code) in cases {
        let (status, error) = server.post(&path, body).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{code}");
        assert_eq!(error["error"], code);
    }
    let (status, _) = server
        .post(
            "/api/host/events/00000000-0000-0000-0000-000000000000/boards",
            json!({ "title": "B", "questions": [open_text("Why?", "blocks")] }),
        )
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn publishing_starts_a_new_version_and_keeps_earlier_answers() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await;
    let board_id = id(&board);
    let first = id(&board["questions"][0]);
    assert_eq!(board["version"], 1);
    server.open(&board_id).await;
    let participant = guest(&server.base, &board_id).await;
    answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Speed" }),
    )
    .await;

    // Publishing works with answers present; even an effect-only change is a new version.
    let (status, published) = server
        .post(
            &format!("/api/host/boards/{board_id}/publish"),
            json!({ "questions": [open_text("Why?", "bars"), open_text("And how?", "blocks")] }),
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(published["version"], 2);
    assert_eq!(published["status"], "open");
    assert_eq!(published["answer_count"], 0);
    assert_eq!(published["questions"].as_array().unwrap().len(), 2);
    assert_eq!(published["questions"][0]["effect_id"], "bars");
    let second = id(&published["questions"][0]);
    assert_ne!(second, first);

    // Results, the participant page and answers all move to the new version.
    let results = server.results(&board_id).await;
    assert_eq!(results.as_array().unwrap().len(), 2);
    assert_eq!(results[0]["submission_count"], 0);
    let (_, view) = send(participant.get(server.url(&format!("/api/boards/{board_id}")))).await;
    assert_eq!(view["questions"][0]["id"], second.as_str());
    assert_eq!(view["questions"][0]["submitted"], false);
    let (status, body) = answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Late" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::CONFLICT, Some("question_outdated"))
    );
    let (status, _) = answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": second, "text": "Speed" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    // Clearing affects only the current version.
    let (_, cleared) = server
        .post(
            &format!("/api/host/boards/{board_id}/answers/clear"),
            json!({}),
        )
        .await;
    assert_eq!(cleared["removed"], 1);
}

#[tokio::test]
async fn publications_are_validated() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board_id = id(&server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await);
    let path = format!("/api/host/boards/{board_id}/publish");
    for (body, code) in [
        (json!({ "questions": [] }), "questions_required"),
        (
            json!({ "questions": [open_text("Why?", "Bad Id")] }),
            "invalid_effect",
        ),
    ] {
        let (status, error) = server.post(&path, body).await;
        assert_eq!(
            (status, error["error"].as_str()),
            (StatusCode::UNPROCESSABLE_ENTITY, Some(code))
        );
    }
    let (_, detail) = server.get(&format!("/api/host/boards/{board_id}")).await;
    assert_eq!(
        detail["version"], 1,
        "a rejected publication changes nothing"
    );
    let (status, _) = server
        .post(
            "/api/host/boards/00000000-0000-0000-0000-000000000000/publish",
            json!({ "questions": [open_text("Why?", "blocks")] }),
        )
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn boards_can_be_renamed() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = id(&server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await);
    let path = format!("/api/host/boards/{board}");

    let (status, updated) = server.patch(&path, json!({ "title": "Renamed" })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["title"], "Renamed");
    let (status, body) = server.patch(&path, json!({ "title": "  " })).await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::UNPROCESSABLE_ENTITY, Some("invalid_title"))
    );
}

#[tokio::test]
async fn status_lifecycle_and_delete() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = id(&server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await);
    let (_, closed) = server
        .post(&format!("/api/host/boards/{board}/close"), json!({}))
        .await;
    assert_eq!(closed["status"], "closed");
    let (_, reopened) = server
        .post(&format!("/api/host/boards/{board}/open"), json!({}))
        .await;
    assert_eq!(reopened["status"], "open");

    let (status, _) = server.delete(&format!("/api/host/boards/{board}")).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, body) = server.get(&format!("/api/host/boards/{board}")).await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::NOT_FOUND, Some("board_not_found"))
    );
    let (_, detail) = server.get(&format!("/api/host/events/{event}")).await;
    assert_eq!(detail["boards"], json!([]));
}

#[tokio::test]
async fn board_and_event_streams_announce_changes() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = id(&server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await);
    for path in [
        format!("/api/host/boards/{board}/updates"),
        format!("/api/host/events/{event}/updates"),
    ] {
        let mut stream = server.host.get(server.url(&path)).send().await.unwrap();
        assert_eq!(stream.status(), StatusCode::OK);
        let ready = String::from_utf8(stream.chunk().await.unwrap().unwrap().to_vec()).unwrap();
        assert!(ready.contains("event: ready"), "{ready}");
        server
            .post(&format!("/api/host/boards/{board}/close"), json!({}))
            .await;
        let changed = tokio::time::timeout(std::time::Duration::from_secs(3), stream.chunk())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        assert!(String::from_utf8_lossy(&changed).contains("event: changed"));
    }
    let (status, _) = server
        .get("/api/host/boards/00000000-0000-0000-0000-000000000000/updates")
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn deleting_an_event_removes_its_boards_and_answers() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(&event, json!([open_text("Why?", "blocks")]))
        .await;
    let board_id = id(&board);
    server.open(&board_id).await;
    let participant = guest(&server.base, &board_id).await;
    let (status, _) = answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": id(&board["questions"][0]), "text": "Speed" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, _) = server.delete(&format!("/api/host/events/{event}")).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _) = server.get(&format!("/api/host/events/{event}")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = server.get(&format!("/api/host/boards/{board_id}")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = send(participant.get(server.url(&format!("/api/boards/{board_id}")))).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_, events) = server.get("/api/host/events").await;
    assert_eq!(events, json!([]));

    let (status, _) = server.delete(&format!("/api/host/events/{event}")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
