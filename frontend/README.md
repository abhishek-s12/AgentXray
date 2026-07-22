# AgentXray Frontend Dashboard

A high-performance React + TypeScript + Vite dashboard designed to visualize AI coding agent session traces, token costs, and context waste.

---

## The Scatter Chart: What Does It Mean?

The core visualization of the dashboard is the **Context Waste Map** (the scatter plot). 
- The **horizontal axis (X)** represents the **Token Cost** (or size) of each file read by the agent.
- The **vertical axis (Y)** represents the **Relevance Score** (from `0` to `1`) of that file to the agent's final response (calculated via symbol AST overlap and prompt embedding similarity).

Files in the **bottom-right quadrant** represent **High Cost and Low Relevance**—these files cost a large number of tokens to read but had little to no influence on the final code changes. These are colored **red** and highlighted in the shaded red area. Points in other sections are colored **green** (relevant). Hovering over a dot shows the exact path, token count, and computed relevance score.

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Backend URL
By default, the dashboard expects the API backend at `http://localhost:8000`. You can change this by creating or modifying the `.env` file at the project root:

```env
VITE_API_BASE_URL=http://localhost:8000
```

### 3. Start the Development Server
```bash
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser to view the dashboard.

---

## Testing & Linting

We use Vitest and React Testing Library to test components and formatting helpers.

### Run Tests
```bash
npm run test
```

### Run Linter
```bash
npm run lint
```

---

## Specifications & Limitations

- **Dark Mode Only**: This dashboard is optimized strictly for a dark environment inspired by Chrome DevTools.
- **Desktop Only**: Scoped as a desktop-only dashboard. Responsiveness features are deferred to Phase 2.
