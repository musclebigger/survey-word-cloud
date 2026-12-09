//! Migration 0003 must carry legacy question sets and answers over to boards without loss.

use sqlx::{Row, SqlitePool, sqlite::SqlitePoolOptions};

async fn legacy_database() -> SqlitePool {
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    sqlx::query("PRAGMA foreign_keys = ON")
        .execute(&pool)
        .await
        .unwrap();
    for migration in [
        include_str!("../migrations/0001_initial.sql"),
        include_str!("../migrations/0002_parallel_questions.sql"),
    ] {
        sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    }
    sqlx::raw_sql(
        "INSERT INTO events VALUES ('e1', 'Workshop');
         -- A standalone question from the single-question API, then two question sets.
         INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES ('q0', 'e1', 'Solo?', 0, NULL);
         INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES ('q1', 'e1', 'First?', 0, 's1');
         INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES ('q2', 'e1', 'Second?', 0, 's1');
         INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES ('q3', 'e1', 'Third?', 1, 's2');
         INSERT INTO questions (id, event_id, prompt, is_open, question_set) VALUES ('q4', 'e1', 'Fourth?', 1, 's2');
         INSERT INTO submissions (id, question_id, guest_id) VALUES (1, 'q1', 'g1'), (2, 'q1', 'g2'), (3, 'q3', 'g1');
         INSERT INTO submission_keywords VALUES (1, 'Speed', 'Speed'), (2, 'speed', 'speed'), (3, 'Cost', 'Cost'), (3, 'cost', 'cost');",
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::raw_sql(include_str!("../migrations/0003_boards.sql"))
        .execute(&pool)
        .await
        .unwrap();
    pool
}

async fn apply_0004(pool: &SqlitePool) {
    sqlx::raw_sql(include_str!("../migrations/0004_question_effects.sql"))
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn question_sets_become_boards() {
    let pool = legacy_database().await;
    let boards: Vec<(String, String, String, String, String)> =
        sqlx::query_as("SELECT id, event_id, title, effect_id, status FROM boards ORDER BY rowid")
            .fetch_all(&pool)
            .await
            .unwrap();
    let expected = [("q0", "closed"), ("s1", "closed"), ("s2", "open")];
    assert_eq!(boards.len(), expected.len());
    for (board, (id, status)) in boards.iter().zip(expected) {
        assert_eq!(board.0, id);
        assert_eq!(
            (board.1.as_str(), board.2.as_str(), board.3.as_str()),
            ("e1", "Workshop", "blocks")
        );
        assert_eq!(board.4, status);
    }

    let questions: Vec<(String, String, i64, String)> = sqlx::query_as(
        "SELECT id, board_id, position, question_type FROM board_questions ORDER BY board_id, position",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let questions: Vec<_> = questions
        .iter()
        .map(|(id, board, position, kind)| (id.as_str(), board.as_str(), *position, kind.as_str()))
        .collect();
    assert_eq!(
        questions,
        [
            ("q0", "q0", 0, "open_text"),
            ("q1", "s1", 0, "open_text"),
            ("q2", "s1", 1, "open_text"),
            ("q3", "s2", 0, "open_text"),
            ("q4", "s2", 1, "open_text"),
        ]
    );
}

#[tokio::test]
async fn answers_are_kept_with_normalized_keys() {
    let pool = legacy_database().await;
    let answers: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM answers")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(answers, 3);
    let texts: Vec<(i64, String, String)> =
        sqlx::query_as("SELECT answer_id, text_key, text FROM answer_texts ORDER BY answer_id")
            .fetch_all(&pool)
            .await
            .unwrap();
    // Answer 3 had "Cost" and "cost": they now share one key, so one row remains.
    let texts: Vec<_> = texts
        .iter()
        .map(|(id, key, text)| (*id, key.as_str(), text.as_str()))
        .collect();
    assert_eq!(texts.len(), 3);
    assert_eq!(texts[0], (1, "speed", "Speed"));
    assert_eq!(texts[1], (2, "speed", "speed"));
    assert_eq!(texts[2].1, "cost");
}

#[tokio::test]
async fn legacy_tables_are_dropped() {
    let pool = legacy_database().await;
    let tables: Vec<String> = sqlx::query("SELECT name FROM sqlite_master WHERE type = 'table'")
        .fetch_all(&pool)
        .await
        .unwrap()
        .iter()
        .map(|row| row.get(0))
        .collect();
    for legacy in ["questions", "submissions", "submission_keywords"] {
        assert!(
            !tables.iter().any(|table| table == legacy),
            "{legacy} still exists"
        );
    }
}

#[tokio::test]
async fn board_effects_move_to_their_questions() {
    let pool = legacy_database().await;
    sqlx::query("UPDATE boards SET effect_id = 'bars' WHERE id = 's2'")
        .execute(&pool)
        .await
        .unwrap();
    apply_0004(&pool).await;

    let effects: Vec<(String, String)> =
        sqlx::query_as("SELECT id, effect_id FROM board_questions ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    let effects: Vec<_> = effects
        .iter()
        .map(|(id, effect)| (id.as_str(), effect.as_str()))
        .collect();
    assert_eq!(
        effects,
        [
            ("q0", "blocks"),
            ("q1", "blocks"),
            ("q2", "blocks"),
            ("q3", "bars"),
            ("q4", "bars"),
        ]
    );
    let board_columns: Vec<String> = sqlx::query("SELECT name FROM pragma_table_info('boards')")
        .fetch_all(&pool)
        .await
        .unwrap()
        .iter()
        .map(|row| row.get(0))
        .collect();
    assert!(!board_columns.iter().any(|column| column == "effect_id"));
}
