use serde::Serialize;

/// One tallied answer: a normalized free-text answer or a choice option.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ResultItem {
    pub key: String,
    pub label: String,
    pub count: i64,
    /// `count / submission_count`. For multiple choice the shares can sum to more than 1.
    pub share: f64,
}

/// Results of one question, in the shape every effect renders.
#[derive(Debug, Clone, Serialize)]
pub struct QuestionResults {
    pub question_id: String,
    pub submission_count: i64,
    /// Highest count first; ties keep the order they were given in.
    pub items: Vec<ResultItem>,
}

impl QuestionResults {
    /// `tallies` are `(key, label, count)` in tie-break order (option position, or first seen).
    pub fn new(
        question_id: String,
        submission_count: i64,
        tallies: Vec<(String, String, i64)>,
    ) -> Self {
        let mut items: Vec<ResultItem> = tallies
            .into_iter()
            .map(|(key, label, count)| ResultItem {
                key,
                label,
                count,
                share: if submission_count == 0 {
                    0.0
                } else {
                    count as f64 / submission_count as f64
                },
            })
            .collect();
        items.sort_by_key(|item| std::cmp::Reverse(item.count));
        Self {
            question_id,
            submission_count,
            items,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sorts_by_count_and_keeps_tie_order() {
        let results = QuestionResults::new(
            "q".into(),
            4,
            vec![
                ("a".into(), "A".into(), 1),
                ("b".into(), "B".into(), 2),
                ("c".into(), "C".into(), 1),
                ("d".into(), "D".into(), 0),
            ],
        );
        let keys: Vec<_> = results.items.iter().map(|item| item.key.as_str()).collect();
        assert_eq!(keys, ["b", "a", "c", "d"]);
        assert_eq!(results.items[0].share, 0.5);
        assert_eq!(results.items[3].share, 0.0);
    }

    #[test]
    fn empty_question_has_zero_shares() {
        let results = QuestionResults::new("q".into(), 0, vec![("a".into(), "A".into(), 0)]);
        assert_eq!(results.items[0].share, 0.0);
    }
}
