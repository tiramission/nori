//! Pure binary split-tree model with spatial neighbor navigation.
//! Directions: `"row"` splits into left | right columns; `"column"` splits into top / bottom rows.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SplitNode {
    #[serde(rename = "leaf")]
    Leaf {
        #[serde(rename = "paneId")]
        pane_id: String,
        #[serde(rename = "sessionId")]
        session_id: u32,
        #[serde(rename = "profileId", default)]
        profile_id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cwd: Option<String>,
    },
    #[serde(rename = "split")]
    Split {
        id: String,
        /// `"row"` (left/right) or `"column"` (top/bottom).
        dir: String,
        /// Fraction of space given to `first` child, clamped to [0.15, 0.85].
        ratio: f32,
        first: Box<SplitNode>,
        second: Box<SplitNode>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LeafInfo {
    pub pane_id: String,
    pub session_id: u32,
}

pub fn leaf(pane_id: &str, session_id: u32, profile_id: &str, cwd: Option<String>) -> SplitNode {
    SplitNode::Leaf {
        pane_id: pane_id.to_string(),
        session_id,
        profile_id: profile_id.to_string(),
        cwd,
    }
}

pub fn parse_tree(json: &str) -> Result<SplitNode, String> {
    serde_json::from_str::<SplitNode>(json).map_err(|e| format!("invalid split tree JSON: {e}"))
}

pub fn tree_to_json(tree: &SplitNode) -> Result<String, String> {
    serde_json::to_string(tree).map_err(|e| format!("serialize split tree failed: {e}"))
}

pub fn leaves(tree: &SplitNode) -> Vec<LeafInfo> {
    let mut out = Vec::new();
    collect_leaves(tree, &mut out);
    out
}

fn collect_leaves(node: &SplitNode, out: &mut Vec<LeafInfo>) {
    match node {
        SplitNode::Leaf {
            pane_id,
            session_id,
            ..
        } => out.push(LeafInfo {
            pane_id: pane_id.clone(),
            session_id: *session_id,
        }),
        SplitNode::Split { first, second, .. } => {
            collect_leaves(first, out);
            collect_leaves(second, out);
        }
    }
}

pub fn first_leaf_id(tree: &SplitNode) -> Option<String> {
    leaves(tree).into_iter().next().map(|l| l.pane_id)
}

pub fn contains_pane(tree: &SplitNode, pane_id: &str) -> bool {
    node_lookup(tree, pane_id).is_some()
}

fn node_lookup<'a>(node: &'a SplitNode, pane_id: &str) -> Option<&'a SplitNode> {
    match node {
        SplitNode::Leaf { pane_id: id, .. } => {
            if id == pane_id {
                Some(node)
            } else {
                None
            }
        }
        SplitNode::Split { first, second, .. } => {
            node_lookup(first, pane_id).or_else(|| node_lookup(second, pane_id))
        }
    }
}

pub fn session_for_pane(tree: &SplitNode, pane_id: &str) -> Option<u32> {
    match node_lookup(tree, pane_id)? {
        SplitNode::Leaf { session_id, .. } => Some(*session_id),
        SplitNode::Split { .. } => None,
    }
}

/// Splits the target leaf into a new parent split containing (old leaf, new leaf).
/// Returns the new tree. The new leaf is placed second (right or bottom).
#[allow(clippy::too_many_arguments)]
pub fn split(
    tree: &SplitNode,
    target_pane_id: &str,
    dir: &str,
    new_pane_id: &str,
    new_session_id: u32,
    new_profile_id: &str,
    new_cwd: Option<String>,
) -> Result<SplitNode, String> {
    if !matches!(dir, "row" | "column") {
        return Err(format!(
            "invalid split direction `{dir}` (expected row|column)"
        ));
    }
    if contains_pane(tree, new_pane_id) {
        return Err(format!("pane `{new_pane_id}` already exists"));
    }
    if !contains_pane(tree, target_pane_id) {
        return Err(format!("target pane `{target_pane_id}` not found"));
    }
    Ok(split_inner(
        tree,
        target_pane_id,
        dir,
        leaf(new_pane_id, new_session_id, new_profile_id, new_cwd),
        format!("s-{}-{}", target_pane_id, new_pane_id),
    ))
}

fn split_inner(
    node: &SplitNode,
    target: &str,
    dir: &str,
    new_leaf: SplitNode,
    split_id: String,
) -> SplitNode {
    match node {
        SplitNode::Leaf { pane_id, .. } if pane_id == target => SplitNode::Split {
            id: split_id,
            dir: dir.to_string(),
            ratio: 0.5,
            first: Box::new(node.clone()),
            second: Box::new(new_leaf),
        },
        SplitNode::Leaf { .. } => node.clone(),
        SplitNode::Split {
            id,
            dir: d,
            ratio,
            first,
            second,
        } => SplitNode::Split {
            id: id.clone(),
            dir: d.clone(),
            ratio: *ratio,
            first: Box::new(split_inner(
                first,
                target,
                dir,
                new_leaf.clone(),
                split_id.clone(),
            )),
            second: Box::new(split_inner(second, target, dir, new_leaf, split_id)),
        },
    }
}

/// Closes a leaf and collapses its parent split into the surviving sibling.
/// Returns `(new_tree_or_none, suggested_focus_pane_id, removed_any)`.
pub fn close(tree: &SplitNode, target_pane_id: &str) -> (Option<SplitNode>, Option<String>, bool) {
    if !contains_pane(tree, target_pane_id) {
        return (Some(tree.clone()), first_leaf_id(tree), false);
    }
    let (next, changed, focus_hint) = close_inner(tree, target_pane_id);
    let focus = focus_hint.or_else(|| next.as_ref().and_then(first_leaf_id));
    (next, focus, changed)
}

fn close_inner(node: &SplitNode, target: &str) -> (Option<SplitNode>, bool, Option<String>) {
    match node {
        SplitNode::Leaf { pane_id, .. } if pane_id == target => (None, true, None),
        SplitNode::Leaf { .. } => (Some(node.clone()), false, None),
        SplitNode::Split {
            id,
            dir,
            ratio,
            first,
            second,
        } => {
            let (nf, cf, hf) = close_inner(first, target);
            if cf {
                return match nf {
                    None => {
                        // Left child leaf removed entirely: this Split collapses to `second`.
                        let collapsed = (**second).clone();
                        let focus = hf.or_else(|| first_leaf_id(&collapsed));
                        (Some(collapsed), true, focus)
                    }
                    Some(updated_first) => {
                        let focus = hf.clone().or_else(|| first_leaf_id(&updated_first));
                        (
                            Some(SplitNode::Split {
                                id: id.clone(),
                                dir: dir.clone(),
                                ratio: *ratio,
                                first: Box::new(updated_first),
                                second: second.clone(),
                            }),
                            true,
                            focus,
                        )
                    }
                };
            }
            let (ns, cs, hs) = close_inner(second, target);
            if cs {
                return match ns {
                    None => {
                        let collapsed = (**first).clone();
                        let focus = first_leaf_id(&collapsed);
                        (Some(collapsed), true, focus)
                    }
                    Some(updated_second) => {
                        let focus = hs.clone().or_else(|| first_leaf_id(&updated_second));
                        (
                            Some(SplitNode::Split {
                                id: id.clone(),
                                dir: dir.clone(),
                                ratio: *ratio,
                                first: first.clone(),
                                second: Box::new(updated_second),
                            }),
                            true,
                            focus,
                        )
                    }
                };
            }
            let _ = (nf, ns);
            (Some(node.clone()), false, None)
        }
    }
}
/// Sets ratio of split with `split_id`, clamped to [0.15, 0.85].
pub fn set_ratio(tree: &SplitNode, split_id: &str, ratio: f32) -> (SplitNode, bool) {
    if !ratio.is_finite() {
        return (tree.clone(), false);
    }
    let clamped = ratio.clamp(0.15, 0.85);
    set_ratio_inner(tree, split_id, clamped)
}

fn set_ratio_inner(node: &SplitNode, split_id: &str, ratio: f32) -> (SplitNode, bool) {
    match node {
        SplitNode::Leaf { .. } => (node.clone(), false),
        SplitNode::Split {
            id,
            dir,
            ratio: r,
            first,
            second,
        } => {
            if id == split_id {
                return (
                    SplitNode::Split {
                        id: id.clone(),
                        dir: dir.clone(),
                        ratio,
                        first: first.clone(),
                        second: second.clone(),
                    },
                    true,
                );
            }
            let (nf, cf) = set_ratio_inner(first, split_id, ratio);
            let (ns, cs) = set_ratio_inner(second, split_id, ratio);
            (
                SplitNode::Split {
                    id: id.clone(),
                    dir: dir.clone(),
                    ratio: *r,
                    first: Box::new(nf),
                    second: Box::new(ns),
                },
                cf || cs,
            )
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct Rect {
    x: f32,
    y: f32,
    w: f32,
    h: f32,
}

fn layout_rects(node: &SplitNode, r: Rect, out: &mut Vec<(String, Rect)>) {
    match node {
        SplitNode::Leaf { pane_id, .. } => out.push((pane_id.clone(), r)),
        SplitNode::Split {
            dir,
            ratio,
            first,
            second,
            ..
        } => {
            if dir == "row" {
                let w1 = r.w * ratio;
                layout_rects(
                    first,
                    Rect {
                        x: r.x,
                        y: r.y,
                        w: w1,
                        h: r.h,
                    },
                    out,
                );
                layout_rects(
                    second,
                    Rect {
                        x: r.x + w1,
                        y: r.y,
                        w: r.w - w1,
                        h: r.h,
                    },
                    out,
                );
            } else {
                let h1 = r.h * ratio;
                layout_rects(
                    first,
                    Rect {
                        x: r.x,
                        y: r.y,
                        w: r.w,
                        h: h1,
                    },
                    out,
                );
                layout_rects(
                    second,
                    Rect {
                        x: r.x,
                        y: r.y + h1,
                        w: r.w,
                        h: r.h - h1,
                    },
                    out,
                );
            }
        }
    }
}

/// Spatial directional focus: finds the best pane adjacent in `direction` ("left"|"right"|"up"|"down").
pub fn neighbor(tree: &SplitNode, current_pane_id: &str, direction: &str) -> Option<String> {
    let mut rects = Vec::new();
    layout_rects(
        tree,
        Rect {
            x: 0.0,
            y: 0.0,
            w: 1.0,
            h: 1.0,
        },
        &mut rects,
    );
    let (_, cur) = rects.iter().find(|(id, _)| id == current_pane_id)?;
    let (cx, cy) = (cur.x + cur.w / 2.0, cur.y + cur.h / 2.0);
    let mut best: Option<(f32, String)> = None;
    for (id, r) in &rects {
        if id == current_pane_id {
            continue;
        }
        let (tx, ty) = (r.x + r.w / 2.0, r.y + r.h / 2.0);
        let (primary, perp) = match direction {
            "left" if r.x + r.w <= cur.x + 1e-4 => (cx - tx, (ty - cy).abs()),
            "right" if r.x >= cur.x + cur.w - 1e-4 => (tx - cx, (ty - cy).abs()),
            "up" if r.y + r.h <= cur.y + 1e-4 => (cy - ty, (tx - cx).abs()),
            "down" if r.y >= cur.y + cur.h - 1e-4 => (ty - cy, (tx - cx).abs()),
            _ => continue,
        };
        // Prefer aligned centers strongly (overlap bonus), penalize perpendicular displacement.
        let overlaps_perp = match direction {
            "left" | "right" => !(r.y + r.h <= cur.y + 1e-4 || r.y >= cur.y + cur.h - 1e-4),
            _ => !(r.x + r.w <= cur.x + 1e-4 || r.x >= cur.x + cur.w - 1e-4),
        };
        let score = primary + perp * 1.5 + if overlaps_perp { 0.0 } else { 2.0 };
        if best.as_ref().map(|(s, _)| score < *s).unwrap_or(true) {
            best = Some((score, id.clone()));
        }
    }
    best.map(|(_, id)| id)
}

/// JSON wrapper used by TSX: `Term.splitTreeJson(...)`.
#[allow(clippy::too_many_arguments)]
pub fn split_json(
    tree_json: &str,
    target: &str,
    dir: &str,
    new_pane: &str,
    new_session: u32,
    new_profile: &str,
    new_cwd: &str,
) -> Result<String, String> {
    let t = parse_tree(tree_json)?;
    let cwd = if new_cwd.trim().is_empty() {
        None
    } else {
        Some(new_cwd.to_string())
    };
    let next = split(&t, target, dir, new_pane, new_session, new_profile, cwd)?;
    tree_to_json(&next)
}

pub fn close_json(tree_json: &str, target: &str) -> Result<String, String> {
    let t = parse_tree(tree_json)?;
    let (next, focus, removed) = close(&t, target);
    let tree_json_out = match &next {
        Some(n) => tree_to_json(n)?,
        None => String::new(),
    };
    Ok(serde_json::json!({
        "tree": tree_json_out,
        "focusPaneId": focus,
        "removed": removed,
    })
    .to_string())
}

pub fn set_ratio_json(tree_json: &str, split_id: &str, ratio: f32) -> Result<String, String> {
    let t = parse_tree(tree_json)?;
    let (next, _) = set_ratio(&t, split_id, ratio);
    tree_to_json(&next)
}

pub fn neighbor_json(tree_json: &str, pane_id: &str, direction: &str) -> String {
    parse_tree(tree_json)
        .ok()
        .and_then(|t| neighbor(&t, pane_id, direction))
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn four_grid() -> SplitNode {
        let t0 = leaf("a", 1, "pwsh", None);
        let t1 = split(&t0, "a", "row", "b", 2, "pwsh", None).unwrap();
        let t2 = split(&t1, "a", "column", "c", 3, "pwsh", None).unwrap();
        split(&t2, "b", "column", "d", 4, "pwsh", None).unwrap()
    }

    #[test]
    fn split_and_close_collapse_preserves_remaining_leaves() {
        let t = four_grid();
        let ls = leaves(&t);
        assert_eq!(ls.len(), 4);
        assert_eq!(
            ls.iter().map(|l| l.pane_id.as_str()).collect::<Vec<_>>(),
            vec!["a", "c", "b", "d"]
        );

        // Closing "a" collapses its parent so tree still has b,c,d
        let (t1, focus, removed) = close(&t, "a");
        assert!(removed);
        assert_eq!(focus.as_deref(), Some("c"));
        let t1 = t1.unwrap();
        assert_eq!(leaves(&t1).len(), 3);
        assert!(!contains_pane(&t1, "a"));
        assert!(contains_pane(&t1, "b"));

        // Closing remaining leaves one by one eventually empties the tree
        let (t2, _, _) = close(&t1, "c");
        let (t3, _, _) = close(&t2.unwrap(), "b");
        let (t4, focus4, _) = close(&t3.unwrap(), "d");
        assert!(t4.is_none());
        assert_eq!(focus4, None);
    }

    #[test]
    fn spatial_neighbor_navigation_handles_nested_asymmetric_splits() {
        let t = four_grid();
        assert_eq!(neighbor(&t, "a", "right").as_deref(), Some("b"));
        assert_eq!(neighbor(&t, "a", "down").as_deref(), Some("c"));
        assert_eq!(neighbor(&t, "b", "down").as_deref(), Some("d"));
        assert_eq!(neighbor(&t, "c", "right").as_deref(), Some("d"));
        assert_eq!(neighbor(&t, "d", "left").as_deref(), Some("c"));
        assert_eq!(neighbor(&t, "c", "up").as_deref(), Some("a"));
        assert_eq!(neighbor(&t, "a", "left"), None);

        // Asymmetric ratio 0.85 still resolves neighbor direction correctly
        let mut asym = t.clone();
        // Find first split id and set ratio 0.85
        let sid = match &asym {
            SplitNode::Split { id, .. } => id.clone(),
            _ => unreachable!(),
        };
        asym = set_ratio(&asym, &sid, 0.85).0;
        assert_eq!(neighbor(&asym, "a", "right").as_deref(), Some("b"));
    }

    #[test]
    fn ratio_clamping_and_json_wrappers() {
        let t = four_grid();
        let j = tree_to_json(&t).unwrap();
        let (t2, changed) = set_ratio(&t, "s-a-b", 5.0);
        assert!(changed);
        if let SplitNode::Split { ratio, .. } = &t2 {
            assert!((*ratio - 0.85).abs() < 1e-5);
        } else {
            panic!("expected split root");
        }
        let cj = close_json(&j, "a").unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&cj).unwrap();
        assert_eq!(parsed["removed"], true);
        let inner_tree = parse_tree(parsed["tree"].as_str().unwrap()).unwrap();
        assert!(!contains_pane(&inner_tree, "a"));
        let sj = split_json(&j, "b", "diagonal", "z", 9, "pwsh", "");
        assert!(sj.is_err());
    }
}
