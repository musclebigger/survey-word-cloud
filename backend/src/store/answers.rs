use super::Conn;
use crate::{domain::answer::Answer, error::Result};
use std::collections::{BTreeSet, HashSet};

/// The id of the guest's existing answer to the question, if any.
pub async fn find(conn: &mut Conn, question_id: &str, guest_id: &str) -> Result<Option<i64>> {
    Ok(
        sqlx::query_scalar("SELECT id FROM answers WHERE question_id = ? AND guest_id = ?")
            .bind(question_id)
            .bind(guest_id)
            .fetch_optional(conn)
            .await?,
    )
}

/// Identity of a stored answer: its text keys or selected option ids (see `Answer::keys`).
pub async fn keys(conn: &mut Conn, answer_id: i64) -> Result<BTreeSet<String>> {
    let keys: Vec<String> = sqlx::query_scalar(
        "SELECT text_key FROM answer_texts WHERE answer_id = ?
         UNION ALL SELECT option_id FROM answer_options WHERE answer_id = ?",
    )
    .bind(answer_id)
    .bind(answer_id)
    .fetch_all(conn)
    .await?;
    Ok(keys.into_iter().collect())
}

pub async fn insert(
    conn: &mut Conn,
    question_id: &str,
    guest_id: &str,
    answer: &Answer,
) -> Result<()> {
    let answer_id = sqlx::query(
        "INSERT INTO answers (question_id, guest_id, created_at) VALUES (?, ?, unixepoch())",
    )
    .bind(question_id)
    .bind(guest_id)
    .execute(&mut *conn)
    .await?
    .last_insert_rowid();
    match answer {
        Answer::Text { key, text } => {
            sqlx::query("INSERT INTO answer_texts (answer_id, text_key, text) VALUES (?, ?, ?)")
                .bind(answer_id)
                .bind(key)
                .bind(text)
                .execute(&mut *conn)
                .await?;
        }
        Answer::Options(option_ids) => {
            for option_id in option_ids {
                sqlx::query("INSERT INTO answer_options (answer_id, option_id) VALUES (?, ?)")
                    .bind(answer_id)
                    .bind(option_id)
                    .execute(&mut *conn)
                    .await?;
            }
        }
    }
    Ok(())
}

/// Answers to the board's current version.
pub async fn count_current(conn: &mut Conn, board_id: &str) -> Result<i64> {
    Ok(sqlx::query_scalar(
        "SELECT COUNT(*) FROM answers a
         JOIN board_questions q ON q.id = a.question_id
         JOIN boards b ON b.id = q.board_id AND b.version = q.version
         WHERE b.id = ?",
    )
    .bind(board_id)
    .fetch_one(conn)
    .await?)
}

/// Deletes the answers to the board's current version; earlier versions are left untouched.
/// Answer texts and options go with them (ON DELETE CASCADE).
pub async fn clear_current(conn: &mut Conn, board_id: &str) -> Result<u64> {
    Ok(sqlx::query(
        "DELETE FROM answers WHERE question_id IN (
             SELECT q.id FROM board_questions q
             JOIN boards b ON b.id = q.board_id AND b.version = q.version
             WHERE b.id = ?)",
    )
    .bind(board_id)
    .execute(conn)
    .await?
    .rows_affected())
}

pub async fn answered_questions(
    conn: &mut Conn,
    board_id: &str,
    guest_id: &str,
) -> Result<HashSet<String>> {
    let ids: Vec<String> = sqlx::query_scalar(
        "SELECT a.question_id FROM answers a JOIN board_questions q ON q.id = a.question_id
         WHERE q.board_id = ? AND a.guest_id = ?",
    )
    .bind(board_id)
    .bind(guest_id)
    .fetch_all(conn)
    .await?;
    Ok(ids.into_iter().collect())
}
