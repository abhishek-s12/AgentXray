# Design Tokens (AgentXray Visual Polish)

This document establishes the updated, premium design system tokens for AgentXray. These tokens are mapped directly into Tailwind v4 variables inside `frontend/src/styles/globals.css` to ensure consistent typography, layering, spacing, and interaction dynamics across the entire application.

---

## 1. Color Scale (intentional layering)

To create visual depth in dark mode, we establish a 4-step surface level scale using custom semantic colors:

| Token | CSS Variable / Tailwind | Value | Description |
| :--- | :--- | :--- | :--- |
| **App Background** | `--color-background` / `bg-background` | `#08090a` | Deep neutral black backdrop |
| **Surface Level 1** | `--color-surface-card` / `bg-card` | `#111215` | Default card and page section background |
| **Surface Level 2** | `--color-surface-hover` / `bg-card-hover` | `#1a1c20` | Hovered elements, interactive sections |
| **Surface Level 3** | `--color-surface-elevated` / `bg-elevated` | `#22242b` | Modals, drop-down menus, active overlays |
| **Border Low** | `--color-border` / `border-border` | `#1e2025` | Standard low-contrast element border |
| **Border High** | `--color-border-high` / `border-border-high` | `#2f323a` | High-contrast borders for active elements |

---

## 2. Restrained Accent Color

We use a single, confident primary brand color with sparse application for focal actions and active selection states.

- **Primary / Accent**: `--color-primary` / `text-primary` (`#6366f1` - Indigo-500)
- **Primary Hover**: `--color-primary-hover` / `bg-primary-hover` (`#4f46e5` - Indigo-600)
- **Primary Muted**: `--color-primary-muted` (`rgba(99, 102, 241, 0.15)`)

---

## 3. Muted Severity States (Desaturated & Premium)

Saturated reds, greens, and yellows trigger alert fatigue. We map them to sophisticated, desaturated tones matching modern tools like Datadog and Linear.

- **Success (High Relevance / Low Waste)**:
  - Text/Icon: `--color-success` (`#10b981` / Emerald-500)
  - Background: `--color-success-bg` (`rgba(16, 185, 129, 0.08)`)
  - Border: `--color-success-border` (`rgba(16, 185, 129, 0.2)`)
- **Warning (Mid Relevance / Mid Waste)**:
  - Text/Icon: `--color-warning` (`#f59e0b` / Amber-500)
  - Background: `--color-warning-bg` (`rgba(245, 158, 11, 0.08)`)
  - Border: `--color-warning-border` (`rgba(245, 158, 11, 0.2)`)
- **Danger (Low Relevance / High Waste)**:
  - Text/Icon: `--color-danger` (`#ef4444` / Red-500)
  - Background: `--color-danger-bg` (`rgba(239, 68, 68, 0.08)`)
  - Border: `--color-danger-border` (`rgba(239, 68, 68, 0.2)`)

---

## 4. Typography & Rhythm

To align data elements visually and elevate page hierarchy:

- **Monospace Alignment**: All numbers (token counts, percentages, costs, and durations) use a monospace typeface (`font-mono`) or have tabular-numbers enabled via `font-feature-settings: "tnum"`.
- **Primary Type**: `Inter` paired with browser default system fallbacks for a clean, professional sans-serif appearance.
- **Font Scale**:
  - `text-[10px]` / `leading-none` for metadata, labels, and small badges.
  - `text-xs` (`12px`) for helper copy and table content.
  - `text-sm` (`14px`) for primary description text and labels.
  - `text-base` (`16px`) for base page body layout.
  - `text-lg` (`18px`) for subsection headers.
  - `text-xl` (`20px`) for page headers.
  - `text-2xl` (`24px`) for data indicators and summary metric displays.

---

## 5. Spacing Scale

Strict adherence to a **4px vertical/horizontal rhythm**:
- Margins and paddings must align to Tailwind values: `space-x-1` (4px), `space-x-2` (8px), `space-x-3` (12px), `space-x-4` (16px), `space-x-6` (24px), `space-x-8` (32px).
- Elements of similar visual height (buttons, badges, inputs) are standardized to `h-8` (32px) or `h-9` (36px).

---

## 6. Motion & Micro-interactions

- **Transitions**: Smooth interactive changes use `--transition-normal` (`150ms cubic-bezier(0.16, 1, 0.3, 1)`) for background, color, and border-color hover styles.
- **Interactive Scale**: Buttons and interactive list items scale down slightly on press state (`active:scale-[0.98]`).
- **Entrance Animation**: All page transitions and tab changes use a fade-in + translate-up slide (`opacity: 0, translateY: 4px` to `opacity: 1, translateY: 0`) over 200ms with ease-out using Framer Motion.
