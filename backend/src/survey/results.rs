use super::{Question, participant};
use crate::{
    State, auth,
    error::{Error, Result},
};
use axum::{
    Json,
    extract::{Path, Query, State as AxumState},
    http::StatusCode,
};
use axum_extra::extract::cookie::CookieJar;
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct Filter {
    question_id: Option<String>,
}

#[derive(Serialize)]
pub struct Keyword {
    word: String,
    count: i64,
    share: f64,
}

#[derive(Serialize)]
pub struct Results {
    question: Option<Question>,
    submission_count: i64,
    keywords: Vec<Keyword>,
}

pub async fn results(
    AxumState(state): AxumState<State>,
    Path(event): Path<String>,
    jar: CookieJar,
    Query(filter): Query<Filter>,
) -> Result<Json<Results>> {
    auth::require(&state, &jar).await?;
    participant::ensure_event(&state, &event).await?;
    let mut transaction = state.pool.begin().await?;
    let question: Option<Question> = sqlx::query_as(
        "SELECT id, prompt, is_open FROM questions WHERE event_id = ? AND (? IS NULL OR id = ?) ORDER BY rowid DESC LIMIT 1"
    ).bind(&event).bind(&filter.question_id).bind(&filter.question_id)
        .fetch_optional(&mut *transaction).await?;
    let Some(question) = question else {
        if filter.question_id.is_some() {
            return Err(Error(StatusCode::NOT_FOUND, "question_not_found"));
        }
        return Ok(Json(Results {
            question: None,
            submission_count: 0,
            keywords: Vec::new(),
        }));
    };
    let result = snapshot(&mut transaction, question).await?;
    transaction.commit().await?;
    Ok(Json(result))
}

pub(super) async fn snapshot(
    connection: &mut sqlx::SqliteConnection,
    question: Question,
) -> Result<Results> {
    let submission_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM submissions WHERE question_id = ?")
            .bind(&question.id)
            .fetch_one(&mut *connection)
            .await?;
    let rows: Vec<(String, i64)> = sqlx::query_as(
        "SELECT k.word, COUNT(*) AS frequency FROM submissions s
         JOIN submission_keywords k ON k.submission_id = s.id
         WHERE s.question_id = ? GROUP BY k.word ORDER BY frequency DESC, k.word",
    )
    .bind(&question.id)
    .fetch_all(&mut *connection)
    .await?;

    let keywords = rows
        .into_iter()
        .map(|(word, count)| Keyword {
            word,
            count,
            share: count as f64 / submission_count as f64,
        })
        .collect();
    Ok(Results {
        question: Some(question),
        submission_count,
        keywords,
    })
}
