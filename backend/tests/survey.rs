use reqwest::{Client, StatusCode};
use serde_json::{Value, json};
use std::{sync::Arc, time::Duration};
use tokio::{sync::Barrier, task::JoinSet};

struct TestServer {
    _directory: tempfile::TempDir,
    base: String,
    host: Client,
}

impl TestServer {
    async fn start() -> Self {
        let directory = tempfile::tempdir().unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let app = survey_word_cloud::app(
            &directory.path().join("test.db"),
            base.clone(),
            "integration-password",
            false,
        )
        .await
        .unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let host = client();
        assert_eq!(
            host.post(format!("{base}/api/host/login"))
                .json(&json!({"password":"integration-password"}))
                .send()
                .await
                .unwrap()
                .status(),
            StatusCode::NO_CONTENT
        );
        Self {
            _directory: directory,
            base,
            host,
        }
    }

    async fn open(&self) -> (String, String) {
        let event: Value = self
            .host
            .post(format!("{}/api/host/events", self.base))
            .json(&json!({"name":"现场活动"}))
            .send()
            .await
            .unwrap()
            .error_for_status()
            .unwrap()
            .json()
            .await
            .unwrap();
        let id = event["id"].as_str().unwrap().to_owned();
        let question = self.publish(&id).await;
        (id, question)
    }

    async fn publish(&self, event: &str) -> String {
        let question: Value = self
            .host
            .post(format!("{}/api/host/events/{event}/questions", self.base))
            .json(&json!({"prompt":"最关注什么？"}))
            .send()
            .await
            .unwrap()
            .error_for_status()
            .unwrap()
            .json()
            .await
            .unwrap();
        question["id"].as_str().unwrap().to_owned()
    }
}

fn client() -> Client {
    Client::builder()
        .no_proxy()
        .cookie_store(true)
        .timeout(Duration::from_secs(15))
        .build()
        .unwrap()
}

async fn join(client: &Client, base: &str, event: &str) -> Value {
    client
        .post(format!("{base}/api/events/{event}/join"))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap()
}

async fn submit(
    client: &Client,
    base: &str,
    event: &str,
    question: &str,
    words: &[&str],
) -> StatusCode {
    client
        .post(format!("{base}/api/events/{event}/submissions"))
        .json(&json!({"question_id":question,"keywords":words}))
        .send()
        .await
        .unwrap()
        .status()
}

#[tokio::test]
async fn lifecycle_permissions_retry_and_sse() {
    let server = TestServer::start().await;
    let (event, question) = server.open().await;
    let result_url = format!("{}/api/host/events/{event}/results", server.base);
    assert_eq!(
        client().get(&result_url).send().await.unwrap().status(),
        StatusCode::UNAUTHORIZED
    );
    let guest = client();
    assert_eq!(
        join(&guest, &server.base, &event).await["question"]["id"],
        question
    );
    assert_eq!(
        client()
            .get(format!("{}/api/host/events/{event}/updates", server.base))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::UNAUTHORIZED
    );
    let mut stream = server
        .host
        .get(format!("{}/api/host/events/{event}/updates", server.base))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap();
    let first = stream.chunk().await.unwrap().unwrap();
    assert!(String::from_utf8_lossy(&first).contains("event: ready"));
    let words = [" 沟通 ", "沟通", "效率"];
    assert_eq!(
        submit(&guest, &server.base, &event, &question, &words).await,
        StatusCode::CREATED
    );
    let update = tokio::time::timeout(Duration::from_secs(3), stream.chunk())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(String::from_utf8_lossy(&update).contains("event: changed"));
    let stats: Value = server
        .host
        .get(&result_url)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats["submission_count"], 1);
    assert_eq!(stats["keywords"].as_array().unwrap().len(), 2);
    let next = server.publish(&event).await;
    assert_eq!(
        submit(&guest, &server.base, &event, &question, &words).await,
        StatusCode::OK
    );
    assert_eq!(
        server
            .host
            .post(format!(
                "{}/api/host/events/{event}/questions/{next}/close",
                server.base
            ))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        submit(&guest, &server.base, &event, &next, &words).await,
        StatusCode::CONFLICT
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn two_hundred_independent_guests_submit_concurrently() {
    let server = TestServer::start().await;
    let (event, question) = server.open().await;
    let barrier = Arc::new(Barrier::new(200));
    let mut tasks = JoinSet::new();
    for index in 0..200 {
        let (base, event, question, barrier) = (
            server.base.clone(),
            event.clone(),
            question.clone(),
            barrier.clone(),
        );
        tasks.spawn(async move {
            let guest = client();
            let joined = join(&guest, &base, &event).await;
            barrier.wait().await;
            assert_eq!(joined["question"]["id"], question);
            let group = if index % 2 == 0 { "协作" } else { "效率" };
            assert_eq!(
                submit(&guest, &base, &event, &question, &["沟通", group]).await,
                StatusCode::CREATED
            );
            assert_eq!(
                submit(&guest, &base, &event, &question, &["沟通", group]).await,
                StatusCode::OK
            );
        });
    }
    let results_url = format!("{}/api/host/events/{event}/results", server.base);
    let reader = tokio::spawn({
        let host = server.host.clone();
        let url = results_url.clone();
        async move {
            loop {
                let snapshot: Value = host
                    .get(&url)
                    .send()
                    .await
                    .unwrap()
                    .error_for_status()
                    .unwrap()
                    .json()
                    .await
                    .unwrap();
                let total = snapshot["submission_count"].as_u64().unwrap();
                assert!(
                    snapshot["keywords"]
                        .as_array()
                        .unwrap()
                        .iter()
                        .all(|word| word["count"].as_u64().unwrap() <= total)
                );
                if total == 200 {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        }
    });
    tokio::time::timeout(Duration::from_secs(30), async {
        while let Some(result) = tasks.join_next().await {
            result.unwrap();
        }
        reader.await.unwrap();
    })
    .await
    .unwrap();
    let stats: Value = server
        .host
        .get(results_url)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats["submission_count"], 200);
    assert_eq!(
        stats["keywords"][0],
        json!({"word":"沟通","count":200,"share":1.0})
    );
    assert_eq!(stats["keywords"][1]["count"], 100);
    assert_eq!(stats["keywords"][2]["count"], 100);
}
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn deadline_race_agrees_with_persisted_counts() {
    let server = TestServer::start().await;
    let (event, question) = server.open().await;
    let barrier = Arc::new(Barrier::new(21));
    let mut tasks = JoinSet::new();
    for _ in 0..20 {
        let (base, event, question, barrier) = (
            server.base.clone(),
            event.clone(),
            question.clone(),
            barrier.clone(),
        );
        tasks.spawn(async move {
            let guest = client();
            let joined = join(&guest, &base, &event).await;
            barrier.wait().await;
            assert_eq!(joined["question"]["id"], question);
            submit(&guest, &base, &event, &question, &["沟通"]).await
        });
    }
    tokio::time::timeout(Duration::from_secs(20), barrier.wait())
        .await
        .unwrap();
    let closed = server
        .host
        .post(format!(
            "{}/api/host/events/{event}/questions/{question}/close",
            server.base
        ))
        .send()
        .await
        .unwrap();
    assert_eq!(closed.status(), StatusCode::NO_CONTENT);
    let mut accepted = 0;
    while let Some(result) = tasks.join_next().await {
        match result.unwrap() {
            StatusCode::CREATED => accepted += 1,
            StatusCode::CONFLICT => {}
            other => panic!("unexpected status {other}"),
        }
    }
    let stats: Value = server
        .host
        .get(format!("{}/api/host/events/{event}/results", server.base))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats["submission_count"], accepted);
    assert_eq!(stats["question"]["is_open"], false);
    let guest = client();
    assert!(join(&guest, &server.base, &event).await["question"].is_null());
    assert_eq!(
        submit(&guest, &server.base, &event, &question, &["沟通"]).await,
        StatusCode::CONFLICT
    );
}
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn simultaneous_questions_keep_independent_counts() {
    let server = TestServer::start().await;
    let (event, _) = server.open().await;
    let base = format!("{}/api/host/events/{event}", server.base);
    let questions: Vec<Value> = server.host.post(format!("{base}/question-set"))
        .json(&json!({"prompts":["Why One Agent Is Not Always Enough?", "Why Build Your Own Agent?"]}))
        .send().await.unwrap().error_for_status().unwrap().json().await.unwrap();
    let first = questions[0]["id"].as_str().unwrap();
    let second = questions[1]["id"].as_str().unwrap();
    let guest = client();
    join(&guest, &server.base, &event).await;
    assert_eq!(
        submit(&guest, &server.base, &event, second, &["Ownership"]).await,
        StatusCode::CREATED
    );
    let stats: Vec<Value> = server
        .host
        .get(format!("{base}/boards"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats[0]["submission_count"], 0);
    assert_eq!(stats[1]["keywords"][0]["word"], "Ownership");
    assert_eq!(
        submit(&guest, &server.base, &event, first, &["Expertise"]).await,
        StatusCode::CREATED
    );
    let stats: Vec<Value> = server
        .host
        .get(format!("{base}/boards"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats[0]["keywords"][0]["word"], "Expertise");
    assert_eq!(stats[1]["submission_count"], 1);
    assert_eq!(
        server
            .host
            .post(format!("{base}/question-set/close"))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NO_CONTENT
    );
    let newcomer = client();
    join(&newcomer, &server.base, &event).await;
    for question in [first, second] {
        assert_eq!(
            submit(&newcomer, &server.base, &event, question, &["Late"]).await,
            StatusCode::CONFLICT
        );
    }
}

#[tokio::test]
async fn host_can_clear_submissions_and_guests_answer_again() {
    let server = TestServer::start().await;
    let (event, _) = server.open().await;
    let base = format!("{}/api/host/events/{event}", server.base);
    let questions: Vec<Value> = server
        .host
        .post(format!("{base}/question-set"))
        .json(&json!({"prompts":["First?", "Second?"]}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let first = questions[0]["id"].as_str().unwrap();
    let guest = client();
    join(&guest, &server.base, &event).await;
    assert_eq!(
        submit(&guest, &server.base, &event, first, &["Expertise"]).await,
        StatusCode::CREATED
    );

    let anonymous = client();
    assert_eq!(
        anonymous
            .post(format!("{base}/submissions/clear"))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::UNAUTHORIZED
    );

    let cleared: Value = server
        .host
        .post(format!("{base}/submissions/clear"))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(cleared["removed"], 1);
    let stats: Vec<Value> = server
        .host
        .get(format!("{base}/boards"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats[0]["submission_count"], 0);
    assert_eq!(stats[0]["keywords"].as_array().unwrap().len(), 0);
    assert_eq!(stats[0]["question"]["is_open"], true);

    let guest_view: Vec<Value> = guest
        .get(format!("{}/api/events/{event}/questions", server.base))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(guest_view[0]["submitted"], false);
    assert_eq!(
        submit(&guest, &server.base, &event, first, &["Ownership"]).await,
        StatusCode::CREATED
    );
}
