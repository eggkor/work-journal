/**
 * Conventional Commits, enforced on the commit-msg hook (.husky/commit-msg).
 *
 * The default type-enum from config-conventional is exactly the set of types
 * `.versionrc.json` knows how to render, so the two stay in step by default.
 * If you add a type here, add it there too, or commits of that type silently
 * vanish from CHANGELOG.md instead of being rejected.
 */
export default {
  extends: ["@commitlint/config-conventional"],
};
