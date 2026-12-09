use super::Question;
use crate::error::{Error, Result, required};
use axum::http::StatusCode;
use sqlx::SqlitePool;
use std::collections::BTreeMap;
use uuid::Uuid;

pub async fn publish(pool: &SqlitePool, event: &str, prompt: &str) -> Result<Question> {
    let prompt = required(prompt, 300)?.to_owned();
    let id = Uuid::new_v4().to_string();
    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    sqlx::query("UPDATE questions SET is_open = 0 WHERE event_id = ? AND is_open = 1")
        .bind(event)
        .execute(&mut *transaction)
        .await?;
    let inserted = sqlx::query("INSERT INTO questions (id, event_id, prompt, is_open) SELECT ?, id, ?, 1 FROM events WHERE id = ?")
        .bind(&id)
        .bind(&prompt)
        .bind(event)
        .execute(&mut *transaction)
        .await?;
    if inserted.rows_affected() == 0 {
        return Err(Error(StatusCode::NOT_FOUND, "event_not_found"));
    }
    transaction.commit().await?;
    Ok(Question {
        id,
        prompt,
        is_open: true,
    })
}

pub async fn close(pool: &SqlitePool, event: &str, question: &str) -> Result<()> {
    let updated = sqlx::query("UPDATE questions SET is_open = 0 WHERE event_id = ? AND id = ?")
        .bind(event)
        .bind(question)
        .execute(pool)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(Error(StatusCode::NOT_FOUND, "question_not_found"));
    }
    Ok(())
}

pub async fn submit(
    pool: &SqlitePool,
    event: &str,
    question: &str,
    guest: &str,
    keywords: &[String],
) -> Result<StatusCode> {
    if !(1..=3).contains(&keywords.len()) {
        return Err(Error(
            StatusCode::UNPROCESSABLE_ENTITY,
            "expected_one_to_three_keywords",
        ));
    }
    let mut words = BTreeMap::new();
    for original in keywords {
        words.entry(required(original, 40)?).or_insert(original);
    }

    let mut transaction = pool.begin_with("BEGIN IMMEDIATE").await?;
    let is_open: Option<bool> =
        sqlx::query_scalar("SELECT is_open FROM questions WHERE id = ? AND event_id = ?")
            .bind(question)
            .bind(event)
            .fetch_optional(&mut *transaction)
            .await?;
    let is_open = is_open.ok_or(Error(StatusCode::NOT_FOUND, "question_not_found"))?;
    let existing: Option<i64> =
        sqlx::query_scalar("SELECT id FROM submissions WHERE question_id = ? AND guest_id = ?")
            .bind(question)
            .bind(guest)
            .fetch_optional(&mut *transaction)
            .await?;
    if let Some(id) = existing {
        let stored: Vec<String> = sqlx::query_scalar(
            "SELECT word FROM submission_keywords WHERE submission_id = ? ORDER BY word",
        )
        .bind(id)
        .fetch_all(&mut *transaction)
        .await?;
        transaction.commit().await?;
        if stored.iter().map(String::as_str).eq(words.keys().copied()) {
            return Ok(StatusCode::OK);
        }
        return Err(Error(StatusCode::CONFLICT, "already_submitted"));
    }
    if !is_open {
        return Err(Error(StatusCode::CONFLICT, "question_closed"));
    }
    let submission = sqlx::query("INSERT INTO submissions (question_id, guest_id) VALUES (?, ?)")
        .bind(question)
        .bind(guest)
        .execute(&mut *transaction)
        .await?
        .last_insert_rowid();
    for (word, original) in words {
        sqlx::query("INSERT INTO submission_keywords VALUES (?, ?, ?)")
            .bind(submission)
            .bind(word)
            .bind(original)
            .execute(&mut *transaction)
            .await?;
    }
    transaction.commit().await?;
    Ok(StatusCode::CREATED)
}
