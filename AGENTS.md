# Project Instructions & Deployment Target

## Authoritative Live URLs
- **Production Store:** https://www.lapiez.com (and https://lapiez.com)
- **Vercel Production Domain:** https://lappy-solution.vercel.app
- **Admin Panel:** https://www.lapiez.com/admin or https://lappy-solution.vercel.app/admin

## Official Repositories & Accounts
- **Official GitHub Repo:** https://github.com/lapiezofficial-store/lappy-solution.git
- **Official GitHub Account:** https://github.com/lapiezofficial-store
- **Official Vercel Team:** `lapiez-solution` (ID: `team_djwpqkzJFYy30aW3EJQ0GDYW`)
- **Official Vercel Project:** `lappy-solution` (ID: `prj_Q2BAqutzrbeYaWuV1reuJAmbsPi4`)
- **Vercel Dashboard URL:** https://vercel.com/lapiez-solution/lappy-solution/

## Deployment Protocol
- Live deployments target `lapiezofficial-store` and `vercel.com/lapiez-solution/lappy-solution/` exclusively.
- Shortcut command: `npm run live`
- Database: Supabase PostgreSQL (`DATABASE_URL` via pooler on port 6543)

---

## GLOBAL PRODUCT DESIGN AND DEVELOPMENT RULES

These rules apply to every page, component, feature, module and future modification in this repository.

### 1. No unnecessary UI
Never add any visible element without a clear functional purpose.
Do not add unnecessary headings, descriptions, subtitles, badges, icons, cards, sections, tooltips, banners, taglines or decorative content.
When uncertain about adding a non-essential element, omit it.

### 2. Minimal professional copy
Use concise, natural and professional interface text.
Do not repeat information.
Do not explain obvious actions.
Do not add descriptions below every heading.
Do not use marketing filler or AI-generated buzzwords.
Do not use technical implementation terminology in business-facing interfaces unless required.

### 3. No unauthorized features
Implement only the requested functionality.
Do not invent additional features, workflows, settings, restrictions or business rules.
Do not expand the scope without explicit authorization.
Use reasonable implementation defaults only when necessary, and disclose important decisions.

### 4. No fabricated information
Never invent statistics, business claims, customer reviews, ratings, revenue, discounts, product information or security guarantees.
Always use actual data.
Use concise empty states when data is unavailable.

### 5. Design consistency
Follow the existing global design system.
Reuse existing components, typography, colors, spacing and layout conventions.
Do not introduce random gradients, animations, colors, icons, shadows or component styles.
Do not redesign unrelated pages while implementing a feature.

### 6. Functional integrity
Preserve all existing working functionality.
Never replace real functionality with mock data.
Do not introduce fake buttons, fake loading behavior or non-functional interactions.
Every visible interactive element must work.

### 7. Technical discipline
Use the existing technology stack.
Avoid unnecessary dependencies.
Reuse existing services, database connections, API conventions and authentication.
Keep code modular, maintainable and secure.
Do not expose private implementation details or credentials.

### 8. Business rule preservation
Never invent business restrictions.
Do not add maximum delivery distance, geographical delivery restrictions, OTP verification or other unrequested rules to the delivery module.
Preserve admin-configurable business settings.

### 9. Accessibility and responsiveness
All interfaces must work on mobile, tablet and desktop.
Preserve accessible labels, keyboard navigation, focus states and meaningful error messages.
Never sacrifice usability for minimalism.

### 10. Mandatory UI review
Before completing any implementation, review every newly added visible element.
Ask:
- Does this element serve a real purpose?
- Is this text necessary?
- Is this information already displayed elsewhere?
- Is this consistent with the existing application?
- Is this feature explicitly requested or technically necessary?
- Does this improve usability?
- Does every interactive element work?
Remove anything that fails this review.

### 11. Completion requirements
Run relevant build, lint and test checks.
Report actual results.
Never claim functionality is working unless verified.
Disclose missing credentials, untested integrations and known limitations.

## GOLDEN RULE

Less UI. Less text. Less clutter. More functionality. More clarity.
Build real commercial software, not AI-generated demonstration interfaces.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
