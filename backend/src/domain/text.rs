use crate::error::{Error, Result};

/// Trims `value` and checks it is non-empty and at most `max_chars` characters.
pub fn required(value: &str, max_chars: usize, code: &'static str) -> Result<String> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max_chars {
        return Err(Error::Invalid(code));
    }
    Ok(value.to_owned())
}

/// Grouping key for free text: whitespace collapsed and lowercased, so "Data  Ownership"
/// and "data ownership" count as the same answer.
pub fn grouping_key(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn required_trims_and_limits() {
        assert_eq!(required("  hi ", 5, "x").unwrap(), "hi");
        assert_eq!(required("   ", 5, "x"), Err(Error::Invalid("x")));
        assert_eq!(required("abcdef", 5, "x"), Err(Error::Invalid("x")));
        assert_eq!(required("沟通效率高", 5, "x").unwrap(), "沟通效率高");
    }

    #[test]
    fn grouping_key_normalizes_case_and_spacing() {
        assert_eq!(grouping_key("  Data   Ownership "), "data ownership");
        assert_eq!(grouping_key("ÉQUIPE"), "équipe");
    }
}
