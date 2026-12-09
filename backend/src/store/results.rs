use super::Conn;
use crate::{
    domain::{question::Question, results::QuestionResults},
    error::Result,
};

/// Tallies one question. Choice questions list every option (zero counts included) in option
/// order; free text lists each distinct answer in first-seen order, labelled with its first
/// spelling. `QuestionResults::new` then ranks them.
pub async fn for_question(conn: &mut Conn, question: &Question) -> Result<QuestionResults> {
    let submission_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM answers WHERE question_id = ?")
            .bind(&question.id)
            .fetch_one(&mut *conn)
            .await?;
    let tallies: Vec<(String, String, i64)> = if question.question_type.is_choice() {
        sqlx::query_as(
            "SELECT o.id, o.label, COUNT(ao.answer_id) FROM question_options o
             LEFT JOIN answer_options ao ON ao.option_id = o.id
             WHERE o.question_id = ? GROUP BY o.id ORDER BY o.position",
        )
        .bind(&question.id)
        .fetch_all(&mut *conn)
        .await?
    } else {
        // SQLite returns the bare column `t.text` from the row holding MIN(t.answer_id).
        let rows: Vec<(String, String, i64, i64)> = sqlx::query_as(
            "SELECT t.text_key, t.text, COUNT(*), MIN(t.answer_id) AS first_answer
             FROM answer_texts t JOIN answers a ON a.id = t.answer_id
             WHERE a.question_id = ? GROUP BY t.text_key ORDER BY first_answer",
        )
        .bind(&question.id)
        .fetch_all(&mut *conn)
        .await?;
        rows.into_iter()
            .map(|(key, label, count, _)| (key, label, count))
            .collect()
    };
    Ok(QuestionResults::new(
        question.id.clone(),
        submission_count,
        tallies,
    ))
}
