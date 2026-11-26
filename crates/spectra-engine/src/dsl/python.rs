//! Python syntax transpiler for Spectra Safe Strategy DSL.
//!
//! Enables quantitative researchers to author strategies using familiar Python
//! syntax (`def on_bar():`, indentation, `#` comments, `True`/`False`, `elif:`)
//! while compiling down to Spectra's deterministic, bounded AST with static
//! lookahead protection and zero-overhead Rust execution speed.

use super::validator::ValidationError;

/// Checks whether a source script is written in Python syntax rather than native Spectra DSL.
#[must_use]
pub fn is_python(source: &str) -> bool {
    let trimmed = source.trim();
    // If it explicitly uses DSL block syntax, treat as DSL.
    if trimmed.contains("on_bar {")
        || trimmed.contains("on_start {")
        || trimmed.contains("on_bar{")
        || trimmed.contains("on_start{")
    {
        return false;
    }

    // Python indicators
    trimmed.contains("def on_bar")
        || trimmed.contains("def on_start")
        || trimmed.contains("elif ")
        || trimmed.contains("True")
        || trimmed.contains("False")
        || trimmed.lines().any(|l| {
            let t = l.trim();
            t.starts_with('#')
                || t.starts_with("import ")
                || t.starts_with("from ")
                || (t.ends_with(':')
                    && (t.starts_with("if ") || t.starts_with("else") || t.starts_with("elif ")))
        })
}

/// Transpiles a Python strategy script into Spectra DSL format.
///
/// # Errors
/// Returns [`ValidationError`] if disallowed constructs (like unbounded loops, imports, classes)
/// or malformed syntax are detected.
pub fn transpile_python(source: &str) -> Result<String, ValidationError> {
    let mut dsl_output = String::new();
    let lines: Vec<&str> = source.lines().collect();

    // Check for disallowed features upfront
    for (line_idx, raw_line) in lines.iter().enumerate() {
        let line_num = line_idx + 1;
        let trimmed = raw_line.trim();

        if trimmed.starts_with("import ") || trimmed.starts_with("from ") {
            return Err(ValidationError {
                line: line_num,
                col: 1,
                message: "import statements are not permitted in sandboxed strategy code. Built-in functions (sma, ema, rsi, min, max, target_shares, etc.) are available globally.".into(),
                code: "disallowed_import",
            });
        }
        if trimmed.starts_with("while ") || trimmed.starts_with("for ") {
            return Err(ValidationError {
                line: line_num,
                col: 1,
                message: "unbounded loops ('while' / 'for') are not permitted in deterministic strategy code. Use lookbacks like close[1] or built-ins like sma().".into(),
                code: "unbounded_loop",
            });
        }
        if trimmed.starts_with("class ") {
            return Err(ValidationError {
                line: line_num,
                col: 1,
                message:
                    "class definitions are not permitted. Define handlers like 'def on_bar():' directly."
                        .into(),
                code: "disallowed_class",
            });
        }
        if trimmed.starts_with("try:") || trimmed.starts_with("except") {
            return Err(ValidationError {
                line: line_num,
                col: 1,
                message:
                    "exception handling ('try' / 'except') is not supported in deterministic strategy code."
                        .into(),
                code: "disallowed_syntax",
            });
        }
    }

    let has_explicit_on_bar = lines.iter().any(|l| l.trim().starts_with("def on_bar"));
    let mut declared_vars = std::collections::HashSet::new();
    let mut indent_stack: Vec<usize> = vec![0];
    let mut current_handler: Option<&'static str> = None;

    // First pass: extract parameters declared before any handler
    let mut script_body_start = 0;
    for (idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if trimmed.starts_with("def on_bar") || trimmed.starts_with("def on_start") {
            script_body_start = idx;
            break;
        }

        // Check if line is a parameter declaration with literal default value
        if let Some(param_dsl) = try_parse_python_param(trimmed) {
            dsl_output.push_str(&param_dsl);
            dsl_output.push('\n');
            script_body_start = idx + 1;
        } else if !has_explicit_on_bar {
            // Not a parameter and no def on_bar: the rest is bare body for on_bar
            script_body_start = idx;
            break;
        }
    }

    // If no explicit `def on_bar`, wrap remaining lines into `on_bar { ... }`
    if !has_explicit_on_bar && script_body_start < lines.len() {
        dsl_output.push_str("\non_bar {\n");
        indent_stack.push(4);
    }

    // Second pass: transpile lines in handlers or bare body
    for raw_line in lines.iter().skip(script_body_start) {
        let raw_indent = get_indentation(raw_line);
        let indent = if !has_explicit_on_bar { raw_indent + 4 } else { raw_indent };
        let trimmed = raw_line.trim();

        if trimmed.is_empty() {
            continue;
        }

        // Comments
        if trimmed.starts_with('#') {
            let comment_text = trimmed.trim_start_matches('#').trim();
            let pad = " ".repeat(indent.max(4));
            dsl_output.push_str(&format!("{pad}// {comment_text}\n"));
            continue;
        }

        // Handler definition: `def on_bar(...):` or `def on_start(...):`
        if trimmed.starts_with("def on_bar") {
            while indent_stack.len() > 1 {
                indent_stack.pop();
                dsl_output.push_str("}\n");
            }
            if current_handler.is_some() {
                dsl_output.push_str("}\n");
            }
            dsl_output.push_str("\non_bar {\n");
            current_handler = Some("on_bar");
            indent_stack = vec![0, indent + 4];
            declared_vars.clear();
            continue;
        }
        if trimmed.starts_with("def on_start") {
            while indent_stack.len() > 1 {
                indent_stack.pop();
                dsl_output.push_str("}\n");
            }
            if current_handler.is_some() {
                dsl_output.push_str("}\n");
            }
            dsl_output.push_str("\non_start {\n");
            current_handler = Some("on_start");
            indent_stack = vec![0, indent + 4];
            declared_vars.clear();
            continue;
        }

        // Dedent for general lines (except else/elif which handle their own transition from then-branch)
        if !trimmed.starts_with("else:") && !trimmed.starts_with("elif ") {
            while indent_stack.len() > 1 && indent < *indent_stack.last().unwrap() {
                indent_stack.pop();
                let pad = " ".repeat(*indent_stack.last().unwrap_or(&0));
                dsl_output.push_str(&format!("{pad}}}\n"));
            }
        }

        let pad = " ".repeat(*indent_stack.last().unwrap_or(&4));

        // Statements
        if trimmed.starts_with("if ") && trimmed.ends_with(':') {
            let cond = clean_python_expr(&trimmed[3..trimmed.len() - 1]);
            dsl_output.push_str(&format!("{pad}if {cond} {{\n"));
            indent_stack.push(indent + 4);
        } else if trimmed.starts_with("elif ") && trimmed.ends_with(':') {
            if indent_stack.len() > 1 && *indent_stack.last().unwrap() > indent {
                indent_stack.pop();
            }
            let cond = clean_python_expr(&trimmed[5..trimmed.len() - 1]);
            let current_pad = " ".repeat(indent);
            dsl_output.push_str(&format!("{current_pad}}} else if {cond} {{\n"));
            indent_stack.push(indent + 4);
        } else if trimmed == "else:" {
            if indent_stack.len() > 1 && *indent_stack.last().unwrap() > indent {
                indent_stack.pop();
            }
            let current_pad = " ".repeat(indent);
            dsl_output.push_str(&format!("{current_pad}}} else {{\n"));
            indent_stack.push(indent + 4);
        } else if trimmed == "pass" {
            dsl_output.push_str(&format!("{pad}// pass\n"));
        } else if trimmed == "return" || trimmed == "return None" {
            dsl_output.push_str(&format!("{pad}return;\n"));
        } else if let Some((var, val)) = parse_python_assignment(trimmed) {
            let clean_val = clean_python_expr(&val);
            if declared_vars.contains(&var) || is_system_var(&var) {
                dsl_output.push_str(&format!("{pad}{var} = {clean_val};\n"));
            } else {
                declared_vars.insert(var.clone());
                dsl_output.push_str(&format!("{pad}let {var} = {clean_val};\n"));
            }
        } else {
            // Expression or function call
            let clean_expr = clean_python_expr(trimmed.trim_end_matches(';'));
            dsl_output.push_str(&format!("{pad}{clean_expr};\n"));
        }
    }

    // Close remaining open blocks
    while indent_stack.len() > 1 {
        indent_stack.pop();
        let pad = " ".repeat(*indent_stack.last().unwrap_or(&0));
        dsl_output.push_str(&format!("{pad}}}\n"));
    }

    Ok(dsl_output)
}

fn get_indentation(s: &str) -> usize {
    let mut count = 0;
    for ch in s.chars() {
        match ch {
            ' ' => count += 1,
            '\t' => count += 4,
            _ => break,
        }
    }
    count
}

fn is_system_var(name: &str) -> bool {
    matches!(
        name,
        "close" | "open" | "high" | "low" | "volume" | "position" | "cash" | "equity" | "bars_count"
    )
}

fn clean_python_expr(expr: &str) -> String {
    let mut res = expr.trim().to_string();

    // Replace Python booleans
    res = res.replace("True", "true").replace("False", "false");

    // Replace `self.` or `ctx.` prefixes commonly written in Python strategies
    res = res.replace("self.", "").replace("ctx.", "");

    // Strip trailing semicolons or colons
    res = res.trim_end_matches(';').trim_end_matches(':').trim().to_string();

    res
}

fn parse_python_assignment(line: &str) -> Option<(String, String)> {
    if !line.contains('=')
        || line.contains("==")
        || line.contains("!=")
        || line.contains("<=")
        || line.contains(">=")
    {
        return None;
    }
    let parts: Vec<&str> = line.splitn(2, '=').collect();
    if parts.len() != 2 {
        return None;
    }
    let lhs = parts[0].trim();
    let rhs = parts[1].trim();

    // If lhs contains type annotation `var: int`, strip it
    let var_name = if let Some(colon_idx) = lhs.find(':') { lhs[..colon_idx].trim() } else { lhs };

    if var_name.chars().all(|c| c.is_alphanumeric() || c == '_') && !var_name.is_empty() {
        Some((var_name.to_string(), rhs.to_string()))
    } else {
        None
    }
}

fn is_literal_value(s: &str) -> bool {
    let t = s.trim();
    if t == "True" || t == "False" || t == "true" || t == "false" {
        return true;
    }
    if (t.starts_with('"') && t.ends_with('"')) || (t.starts_with('\'') && t.ends_with('\'')) {
        return true;
    }
    t.parse::<f64>().is_ok()
}

fn try_parse_python_param(line: &str) -> Option<String> {
    let trimmed = line.trim();
    // If it's already DSL param syntax, accept it
    if trimmed.starts_with("param ") {
        return Some(trimmed.to_string());
    }

    // Match `name: type = default` or `name = default`
    if !trimmed.contains('=') || trimmed.contains("==") {
        return None;
    }

    let parts: Vec<&str> = trimmed.splitn(2, '=').collect();
    let lhs = parts[0].trim();
    let rhs_full = parts[1].trim();

    let (rhs, comment) = if let Some(hash_pos) = rhs_full.find('#') {
        (rhs_full[..hash_pos].trim(), Some(rhs_full[hash_pos + 1..].trim()))
    } else {
        (rhs_full.trim_end_matches(';').trim(), None)
    };

    // Only literal values (numbers, booleans, strings) count as strategy parameter defaults.
    // Expressions like `sma(10)` are calculations for on_bar, not parameter declarations.
    if !is_literal_value(rhs) {
        return None;
    }

    let (name, kind) = if let Some(colon_idx) = lhs.find(':') {
        let n = lhs[..colon_idx].trim();
        let k = lhs[colon_idx + 1..].trim();
        let pt = match k {
            "int" => "int",
            "float" => "float",
            "bool" => "bool",
            _ => "float",
        };
        (n, pt)
    } else {
        let n = lhs;
        let pt = if rhs == "True" || rhs == "False" || rhs == "true" || rhs == "false" {
            "bool"
        } else if rhs.contains('.') {
            "float"
        } else if rhs.parse::<i64>().is_ok() {
            "int"
        } else {
            "float"
        };
        (n, pt)
    };

    if !name.chars().all(|c| c.is_alphanumeric() || c == '_') || name.is_empty() {
        return None;
    }

    let clean_val = match rhs {
        "True" => "true",
        "False" => "false",
        other => other,
    };

    let desc = comment.unwrap_or(name);
    match kind {
        "int" => Some(format!("param {name}: int = {clean_val}, min = 0, max = 1000000, desc = \"{desc}\";")),
        "float" => Some(format!(
            "param {name}: float = {clean_val}, min = -1000000.0, max = 1000000000.0, desc = \"{desc}\";"
        )),
        "bool" => Some(format!("param {name}: bool = {clean_val};")),
        _ => Some(format!("param {name}: float = {clean_val};")),
    }
}
