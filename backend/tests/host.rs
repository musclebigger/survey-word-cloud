mod common;

use common::{TestServer, answer, client, guest, id, send};
use reqwest::StatusCode;
use serde_json::json;

#[tokio::test]
async fn host_api_requires_login() {
    let server = TestServer::start().await;
    let anonymous = client();
    for path in ["/api/host/events", "/api/host/effects"] {
        let (status, body) = send(anonymous.get(server.url(path))).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "host_login_required");
    }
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
async fn effect_catalog_lists_supported_types() {
    let server = TestServer::start().await;
    let (status, effects) = server.get("/api/host/effects").await;
    assert_eq!(status, StatusCode::OK);
    let blocks = effects
        .as_array()
        .unwrap()
        .iter()
        .find(|effect| effect["id"] == "blocks")
        .unwrap();
    assert_eq!(blocks["supported_types"], json!(["open_text"]));
    assert_eq!(blocks["max_questions"], 2);
    let bars = effects
        .as_array()
        .unwrap()
        .iter()
        .find(|effect| effect["id"] == "bars")
        .unwrap();
    assert_eq!(
        bars["supported_types"],
        json!(["single_choice", "multiple_choice", "true_false"])
    );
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
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
        .await;
    let (_, events) = server.get("/api/host/events").await;
    assert_eq!(events[0]["id"], event.as_str());
    assert_eq!(events[0]["board_count"], 1);

    let (status, detail) = server.get(&format!("/api/host/events/{event}")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["name"], "Workshop");
    assert_eq!(detail["boards"][0]["effect_id"], "blocks");
    assert_eq!(detail["boards"][0]["status"], "draft");
    assert_eq!(detail["boards"][0]["question_count"], 1);
    assert_eq!(detail["boards"][0]["answer_count"], 0);

    let (status, _) = server
        .get("/api/host/events/00000000-0000-0000-0000-000000000000")
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn board_binding_is_validated_against_the_effect() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let path = format!("/api/host/events/{event}/boards");
    let open_text = json!({ "prompt": "Why?", "type": "open_text" });
    let cases = [
        (
            json!({ "title": "B", "effect_id": "nope", "questions": [open_text] }),
            "unknown_effect",
        ),
        (
            json!({ "title": "B", "effect_id": "blocks", "questions": [] }),
            "questions_required",
        ),
        (
            json!({ "title": "B", "effect_id": "blocks", "questions": [open_text, open_text, open_text] }),
            "too_many_questions",
        ),
        (
            json!({ "title": "B", "effect_id": "blocks", "questions": [{ "prompt": "Pick", "type": "true_false" }] }),
            "question_type_not_supported",
        ),
        (
            json!({ "title": "B", "effect_id": "bars", "questions": [{ "prompt": "Pick", "type": "single_choice", "options": ["Only"] }] }),
            "invalid_option_count",
        ),
        (
            json!({ "title": " ", "effect_id": "blocks", "questions": [open_text] }),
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
            json!({ "title": "B", "effect_id": "blocks", "questions": [open_text] }),
        )
        .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn questions_are_locked_once_answered() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
        .await;
    let board_id = id(&board);
    let question = id(&board["questions"][0]);
    server.open(&board_id).await;
    let participant = guest(&server.base, &board_id).await;
    answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": question, "text": "Speed" }),
    )
    .await;

    let replacement = json!({ "questions": [{ "prompt": "What now?", "type": "open_text" }] });
    let (status, body) = server
        .put(
            &format!("/api/host/boards/{board_id}/questions"),
            replacement.clone(),
        )
        .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::CONFLICT, Some("board_has_answers"))
    );

    let (status, cleared) = server
        .post(
            &format!("/api/host/boards/{board_id}/answers/clear"),
            json!({}),
        )
        .await;
    assert_eq!(
        (status, cleared["removed"].as_u64()),
        (StatusCode::OK, Some(1))
    );

    let (status, updated) = server
        .put(
            &format!("/api/host/boards/{board_id}/questions"),
            replacement,
        )
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["questions"][0]["prompt"], "What now?");
    assert_eq!(updated["answer_count"], 0);
    assert_eq!(updated["status"], "open");

    // Replacing with a type the effect does not support is refused.
    let (status, body) = server
        .put(
            &format!("/api/host/boards/{board_id}/questions"),
            json!({ "questions": [{ "prompt": "?", "type": "true_false" }] }),
        )
        .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            Some("question_type_not_supported")
        )
    );
}

#[tokio::test]
async fn effect_can_only_be_rebound_when_it_supports_the_questions() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = id(&server
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
        .await);
    let path = format!("/api/host/boards/{board}");

    let (status, body) = server.patch(&path, json!({ "effect_id": "bars" })).await;
    assert_eq!(
        (status, body["error"].as_str()),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            Some("question_type_not_supported")
        )
    );

    let (status, updated) = server.patch(&path, json!({ "title": "Renamed" })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["title"], "Renamed");
    assert_eq!(updated["effect_id"], "blocks");
}

#[tokio::test]
async fn status_lifecycle_and_delete() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = id(&server
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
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
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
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
        .board(
            &event,
            "blocks",
            json!([{ "prompt": "Why?", "type": "open_text" }]),
        )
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
