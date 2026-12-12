# SATORI: Multimodal AI Textbook Tutor

**Retrieve the knowledge. Preserve the visuals. Understand better.**

SATORI is an AI tutor for textbooks and PDFs that contain diagrams. You upload a PDF and ask a question. SATORI answers from the document's own text and shows the **original diagrams and pages** from the book, instead of asking an AI to draw a replacement.

It is built for **image-grounded subjects** (science, engineering, technical manuals), where the correct answer depends on the exact figure, its labels and its structure.


---

## The problem

Most AI document-chat tools work on text. When a question depends on a diagram, they tend to either describe it loosely or generate a new image. A generated diagram can have wrong labels, missing parts or an incorrect structure, and a student has no way to tell.

## The solution

SATORI combines text retrieval and visual retrieval, and checks every answer before showing it:

1. **Text RAG** finds the relevant passages in the uploaded document.
2. **Visual semantic search** finds the original figures that match the question.
3. **Gemini** reads the retrieved text and the original figures, and writes a grounded answer.
4. **An answer harness** checks the answer and triggers a retry or fallback if it is not good enough.
5. The student sees the answer, the **original diagrams** and the **source pages**.

---

## Features

| Feature | What it does |
|---|---|
| PDF upload and processing | Extracts text and embedded images from uploaded PDFs |
| Retrieval-Augmented Generation | Splits text into chunks, retrieves the relevant ones, and answers from the document |
| Original image retrieval | Embeds every extracted figure with OpenCLIP and finds the best matches with Pinecone |
| Vision grounding | Sends retrieved original figures to Gemini, so answers refer to real labels, colours and positions |
| Page references | Returns the pages that support the answer so students can verify it |
| Answer harness | Checks each answer for support, completeness and unsupported claims, and retries when needed |
| Model fallback | Switches to a second Gemini model if the primary model is unavailable |
| MCP tools | Exposes retrieval and image-search operations through the Model Context Protocol |
| Security guardrails | Document-session validation, authenticated image access and request validation |
| Performance monitoring | Logs the time taken by each pipeline stage and the token usage per request |

---

## Architecture

```mermaid
flowchart TD
    A[User] --> B[React + Vite Frontend]
    B --> C[Node.js + Express Backend]

    C --> D[PDF Processing]
    D --> E[Text Extraction]
    D --> F[Image Extraction]

    E --> G[Text Chunking]
    G --> H[PostgreSQL]
    H --> I[RAG Retrieval]

    F --> J[OpenCLIP]
    J --> K[Image Embeddings]
    K --> L[Pinecone]
    L --> M[Original Image Retrieval]

    I --> N[Gemini LLM]
    M --> N

    C --> O[MCP Tool Orchestration]
    O --> I
    O --> M

    N --> P[Answer Harness]
    P --> Q{Answer satisfactory?}
    Q -->|Yes| R[Final Answer]
    Q -->|No| S[Refinement / Fallback]
    S --> P

    C --> T[Security Guardrails]
    T --> O

    C --> U[Backblaze B2 Storage]

    R --> V[Answer + Source Pages + Original Images]
    M --> V
    V --> B
```

_The diagram shows the conceptual flow. The exact order can vary by request._

---

## How a question is processed

1. **Upload:** the PDF is stored in Backblaze B2 and a document session is created.
2. **Processing:** text is extracted and chunked; images are extracted with PyMuPDF, embedded with OpenCLIP and indexed in Pinecone.
3. **Retrieval:** the question retrieves matching text chunks and candidate images.
4. **Ranking:** image candidates are ranked and duplicates are removed.
5. **Generation:** Gemini receives the retrieved text and the top original figures and writes the answer.
6. **Verification:** the harness checks that the answer is supported, complete and free of unsupported claims.
7. **Response:** the frontend shows the answer, the original diagrams and the source pages.

---

## Test results

These numbers come from two real runs on a local machine, using an 8-image test PDF with technical diagrams. They are a small sample and are not a full accuracy benchmark.

| Stage | Run 1 | Run 2 |
|---|---|---|
| Text + image retrieval | 1,051 ms | 1,059 ms |
| Image ranking + de-duplication | 2.1 ms | 1.6 ms |
| Original image loading | 2,575 ms | 2,810 ms |
| Images sent to Gemini | 4 | 4 |
| Gemini prompt tokens | 5,703 | 5,901 |
| Gemini generation | 145.9 s | 63.4 s |
| AI validation | 9.9 s | 2.4 s |
| Validation decision | Accepted | Accepted |
| Total request time | 159.4 s | 69.7 s |

**What the runs show**

- Retrieval and ranking are fast and consistent: about 1 s for text and image retrieval, and a few milliseconds for ranking.
- All 8 test images were extracted, uploaded and indexed in both runs.
- The harness accepted both answers with no unsupported claims.
- Diagram questions about line colours and component positions were answered using the original figure, with page-level sources.

## Known limitations

- **Gemini generation time is the main bottleneck.** It took 63 to 146 seconds in the test runs, even though the prompts were small. Investigating model choice, thinking budget and retries is the top priority.
- **The primary Gemini model returned 503 (high demand) errors** during testing, and the fallback model also failed in one request. Retry and backoff handling needs improvement.
- **Accuracy has not yet been benchmarked.** A larger test set (for example, whether the correct figure appears in the top 3 results) is planned.
- **The project currently runs locally** and is not deployed.

---

## SATORI vs NotebookLM

NotebookLM is a strong, general-purpose research tool. SATORI is not a replacement for it. SATORI is narrower: it focuses on one gap, which is showing the **original figures** from an uploaded PDF next to a grounded answer.

| Capability | NotebookLM | SATORI |
|---|---|---|
| Broad research features (audio and video overviews, quizzes, mind maps, many source types) | Yes | No, focused on textbook question answering |
| Answers grounded in your own documents, with citations | Yes | Yes, with source page references |
| Original figures from an uploaded PDF shown beside the answer | A 2025 review reported that PDF graphics were lost during conversion to text; behaviour may have changed since | Yes: figures are extracted, embedded and retrieved |
| Figure retrieval by visual similarity (OpenCLIP + Pinecone) | Not publicly documented | Yes |
| Answer verification step (harness with retry and fallback) | Not publicly documented | Yes |
| Open source and customisable | No, hosted product | Yes |
| Response speed | Not measured here | Slow in current tests (see Known limitations) |
| Availability | Hosted by Google | Runs locally for now |

_This comparison is based on public reports and Google's announcements as of December 2026. NotebookLM changes often, so check its current behaviour before relying on this table. A side-by-side screenshot using the same PDF and question is the best proof, and one can be added here._

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js, Express |
| LLM | Google Gemini |
| Tool protocol | Model Context Protocol (MCP) |
| Image embeddings | OpenCLIP, PyTorch |
| Vector database | Pinecone |
| Database | PostgreSQL |
| Object storage | Backblaze B2 |
| Document processing | Python, PyMuPDF |
| Languages | JavaScript, Python |

---

## Local setup

### Prerequisites

- Node.js and npm
- Python 3
- PostgreSQL
- Git
- API credentials for Gemini, Pinecone and Backblaze B2

### 1. Clone the backend

```bash
git clone https://github.com/amarjithsingh741-commits/textbook-tutor.git
cd textbook-tutor
```

### 2. Install backend dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the backend directory with your own values for:

- Database connection
- Gemini API key
- Pinecone configuration
- Backblaze B2 configuration
- Image retrieval service URL
- Application and session settings

Use the exact variable names that the source code expects. **Never commit your `.env` file or any API keys.**

### 4. Start the backend

```bash
node server.js
```

The backend runs at `http://localhost:5000`.

### 5. Start the image retrieval service

```bash
pip install -r requirements-image.txt
python scripts/image-retrieval-server.py
```

The service runs at `http://127.0.0.1:8001`.

### 6. Start the frontend

The frontend is in a separate project directory.

```bash
cd path-to-frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Security

- Document-session validation on every request
- Authenticated access to uploaded document images
- Backend request validation
- Secrets kept in environment variables, outside source control
- Guardrails for unsafe inputs and tool interactions

---

## Roadmap

- [ ] Reduce Gemini generation time and add retry with backoff
- [ ] Benchmark retrieval accuracy on a larger question set
- [ ] Improve figure and caption association during PDF extraction
- [ ] Deploy a public demo
- [ ] Support more document formats
- [ ] Page-level retrieval improvements

---

## Author

**Amarjith Singh**, B.Tech Computer Science Engineering, JBIET, Hyderabad

- GitHub: [amarjithsingh741-commits](https://github.com/amarjithsingh741-commits)
- LinkedIn: [Amarjith Singh](https://www.linkedin.com/in/amarjith-singh-689630409)
- Email: amarjithsingh812@gmail.com
-
