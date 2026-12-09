mod common;

use common::{TestServer, answer, client, guest, id, send};
use reqwest::StatusCode;
use serde_json::{Value, json};
use std::sync::Arc;
use tokio::{sync::Barrier, task::JoinSet};

fn option_id(question: &Value, label: &str) -> String {
    question["options"]
        .as_array()
        .unwrap()
        .iter()
        .find(|option| option["label"] == label)
        .map(id)
        .unwrap()
}

#[tokio::test]
async fn open_text_answers_are_grouped_case_insensitively() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(&event,
            json!([{ "prompt": "Why?", "type": "open_text", "effect_id": "blocks" }, { "prompt": "How?", "type": "open_text", "effect_id": "blocks" }]),
        )
        .await;
    let board_id = id(&board);
    let first = id(&board["questions"][0]);

    let alice = guest(&server.base, &board_id).await;
    let (status, body) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Data Ownership" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::CONFLICT, Some("board_not_open"))
    );

    server.open(&board_id).await;
    let (status, _) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Data Ownership" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": " data  ownership " }),
    )
    .await;
    assert_eq!(
        status,
        StatusCode::OK,
        "same answer again is an idempotent retry"
    );
    let (status, body) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Speed" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::CONFLICT, Some("already_submitted"))
    );

    let bob = guest(&server.base, &board_id).await;
    answer(
        &bob,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "DATA OWNERSHIP" }),
    )
    .await;
    let carol = guest(&server.base, &board_id).await;
    answer(
        &carol,
        &server.base,
        &board_id,
        json!({ "question_id": first, "text": "Speed" }),
    )
    .await;

    let results = server.results(&board_id).await;
    assert_eq!(results[0]["submission_count"], 3);
    assert_eq!(
        results[0]["items"][0],
        json!({ "key": "data ownership", "label": "Data Ownership", "count": 2, "share": 2.0 / 3.0 })
    );
    assert_eq!(results[0]["items"][1]["label"], "Speed");
    assert_eq!(results[1]["items"], json!([]));

    let (_, view) = send(alice.get(server.url(&format!("/api/boards/{board_id}")))).await;
    assert_eq!(view["status"], "open");
    assert_eq!(view["questions"][0]["submitted"], true);
    assert_eq!(view["questions"][1]["submitted"], false);
}

#[tokio::test]
async fn choice_answers_count_every_option() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(&event,
            json!([
                { "prompt": "One?", "type": "single_choice", "options": ["A", "B", "C"], "effect_id": "bars" },
                { "prompt": "Many?", "type": "multiple_choice", "options": ["X", "Y", "Z"], "effect_id": "bars" }
            ]),
        )
        .await;
    let board_id = id(&board);
    let (single, multiple) = (&board["questions"][0], &board["questions"][1]);
    server.open(&board_id).await;

    let alice = guest(&server.base, &board_id).await;
    let (status, body) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": id(single), "option_ids": [option_id(single, "A"), option_id(single, "B")] }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (
            StatusCode::UNPROCESSABLE_ENTITY,
            Some("single_option_required")
        )
    );
    let (status, body) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": id(single), "text": "B" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::UNPROCESSABLE_ENTITY, Some("text_not_allowed"))
    );
    let (status, body) = answer(
        &alice,
        &server.base,
        &board_id,
        json!({ "question_id": id(single), "option_ids": [option_id(multiple, "X")] }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::UNPROCESSABLE_ENTITY, Some("unknown_option"))
    );

    let pick = |question: &Value, labels: &[&str]| json!({ "question_id": id(question), "option_ids": labels.iter().map(|label| option_id(question, label)).collect::<Vec<_>>() });
    assert_eq!(
        answer(&alice, &server.base, &board_id, pick(single, &["B"]))
            .await
            .0,
        StatusCode::CREATED
    );
    assert_eq!(
        answer(&alice, &server.base, &board_id, pick(multiple, &["X", "Z"]))
            .await
            .0,
        StatusCode::CREATED
    );
    assert_eq!(
        answer(&alice, &server.base, &board_id, pick(multiple, &["Z", "X"]))
            .await
            .0,
        StatusCode::OK
    );
    let bob = guest(&server.base, &board_id).await;
    answer(&bob, &server.base, &board_id, pick(multiple, &["Z"])).await;

    let results = server.results(&board_id).await;
    let labels = |index: usize| -> Vec<(String, i64)> {
        results[index]["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|item| {
                (
                    item["label"].as_str().unwrap().to_owned(),
                    item["count"].as_i64().unwrap(),
                )
            })
            .collect()
    };
    assert_eq!(
        labels(0),
        [("B".into(), 1), ("A".into(), 0), ("C".into(), 0)]
    );
    assert_eq!(
        labels(1),
        [("Z".into(), 2), ("X".into(), 1), ("Y".into(), 0)]
    );
    assert_eq!(results[1]["submission_count"], 2);
    assert_eq!(results[1]["items"][0]["share"], 1.0);
}

#[tokio::test]
async fn true_false_gets_generated_options() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            json!([{ "prompt": "Agree?", "type": "true_false", "effect_id": "bars" }]),
        )
        .await;
    let question = &board["questions"][0];
    let labels: Vec<_> = question["options"]
        .as_array()
        .unwrap()
        .iter()
        .map(|option| option["label"].clone())
        .collect();
    assert_eq!(labels, [json!("True"), json!("False")]);
}

#[tokio::test]
async fn participants_must_join_and_target_existing_boards() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            json!([{ "prompt": "Why?", "type": "open_text", "effect_id": "blocks" }]),
        )
        .await;
    let board_id = id(&board);
    server.open(&board_id).await;

    let stranger = client();
    let (status, body) = answer(
        &stranger,
        &server.base,
        &board_id,
        json!({ "question_id": id(&board["questions"][0]), "text": "x" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::UNAUTHORIZED, Some("join_required"))
    );

    let (status, body) =
        send(stranger.post(server.url("/api/boards/00000000-0000-0000-0000-000000000000/join")))
            .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::NOT_FOUND, Some("board_not_found"))
    );

    let participant = guest(&server.base, &board_id).await;
    let (status, body) = answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": "missing", "text": "x" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::NOT_FOUND, Some("question_not_found"))
    );

    // A question of another board is not reachable through this board.
    let other = server
        .board(
            &event,
            json!([{ "prompt": "Other?", "type": "open_text", "effect_id": "blocks" }]),
        )
        .await;
    let (status, _) = answer(
        &participant,
        &server.base,
        &board_id,
        json!({ "question_id": id(&other["questions"][0]), "text": "x" }),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn closing_stops_new_answers_but_keeps_results() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            json!([{ "prompt": "Why?", "type": "open_text", "effect_id": "blocks" }]),
        )
        .await;
    let (board_id, question) = (id(&board), id(&board["questions"][0]));
    server.open(&board_id).await;
    let early = guest(&server.base, &board_id).await;
    answer(
        &early,
        &server.base,
        &board_id,
        json!({ "question_id": question, "text": "Early" }),
    )
    .await;
    server
        .post(&format!("/api/host/boards/{board_id}/close"), json!({}))
        .await;

    let late = guest(&server.base, &board_id).await;
    let (status, body) = answer(
        &late,
        &server.base,
        &board_id,
        json!({ "question_id": question, "text": "Late" }),
    )
    .await;
    assert_eq!(
        (status, body["error"].as_str()),
        (StatusCode::CONFLICT, Some("board_not_open"))
    );
    let (status, _) = answer(
        &early,
        &server.base,
        &board_id,
        json!({ "question_id": question, "text": "early" }),
    )
    .await;
    assert_eq!(
        status,
        StatusCode::OK,
        "retrying a stored answer still succeeds after closing"
    );
    assert_eq!(server.results(&board_id).await[0]["submission_count"], 1);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_hundred_guests_answer_concurrently() {
    let server = TestServer::start().await;
    let event = server.event().await;
    let board = server
        .board(
            &event,
            json!([{ "prompt": "Why?", "type": "open_text", "effect_id": "blocks" }]),
        )
        .await;
    let (board_id, question) = (id(&board), id(&board["questions"][0]));
    server.open(&board_id).await;

    let barrier = Arc::new(Barrier::new(200));
    let mut tasks = JoinSet::new();
    for index in 0..200 {
        let (base, board_id, question, barrier) = (
            server.base.clone(),
            board_id.clone(),
            question.clone(),
            barrier.clone(),
        );
        tasks.spawn(async move {
            let participant = guest(&base, &board_id).await;
            barrier.wait().await;
            let word = if index % 2 == 0 { "Even" } else { "Odd" };
            answer(
                &participant,
                &base,
                &board_id,
                json!({ "question_id": question, "text": word }),
            )
            .await
            .0
        });
    }
    while let Some(status) = tasks.join_next().await {
        assert_eq!(status.unwrap(), StatusCode::CREATED);
    }
    let results = server.results(&board_id).await;
    assert_eq!(results[0]["submission_count"], 200);
    assert_eq!(results[0]["items"][0]["count"], 100);
    assert_eq!(results[0]["items"][1]["count"], 100);
}
