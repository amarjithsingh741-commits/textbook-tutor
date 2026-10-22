import { useRef, useState } from "react";
import "./App.css";

const subjects = [
  "Mathematics",
  "Physical Sciences",
  "Biology",
  "English",
  "Social Studies",
  "Hindi",
  "Computer Science",
];

const suggestedQuestions = [
  "Explain photosynthesis in simple words.",
  "What is the first law of reflection?",
  "How do I solve quadratic equations?",
];

function App() {
  const [studentClass, setStudentClass] = useState("Class 10");
  const [subject, setSubject] = useState("Physical Sciences");
  const [question, setQuestion] = useState("");
  const [file, setFile] = useState(null);
  const [answer, setAnswer] = useState("");
  const [fileError, setFileError] = useState("");
  const fileInputRef = useRef(null);

  function handleFile(selectedFile) {
    setFileError("");

    if (!selectedFile) return;

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(selectedFile.type)) {
      setFileError("Please select a PDF, JPG, PNG, or WebP image.");
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setFileError("Please select a file smaller than 10 MB.");
      return;
    }

    setFile(selectedFile);
    setAnswer("");
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (!question.trim() && !file) {
      setAnswer("Please type a question or upload a textbook page first.");
      return;
    }

    setAnswer(
      "Your question is ready! Backend integration comes next. " +
        "Once connected, your tutor will retrieve relevant textbook passages " +
        "and generate an answer based on your selected learning material.",
    );
  }

  function resetChat() {
    setQuestion("");
    setFile(null);
    setAnswer("");
    setFileError("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function chooseSuggestion(suggestion) {
    setQuestion(suggestion);
    setAnswer("");
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="AI Textbook Tutor home">
          <span className="brand-icon" aria-hidden="true">
            ✦
          </span>

          <span>
            <strong>AI Textbook Tutor</strong>
            <small>LEARN FROM YOUR TEXTBOOKS</small>
          </span>
        </a>

        <div className="header-right">
          <span className="status-dot" aria-hidden="true" />
          <span>Learning space</span>
          <div className="avatar" aria-label="Student profile">
            S
          </div>
        </div>
      </header>

      <main id="home" className="main-layout">
        <section className="welcome-section">
          <span className="eyebrow">YOUR LEARNING JOURNEY STARTS HERE</span>

          <h1>
            Understand more.
            <br />
            <span>Learn with confidence.</span>
          </h1>

          <p>
            Your AI-powered study companion for Classes 1 to 10. Ask questions,
            explore your textbooks, and understand difficult topics at your own
            pace.
          </p>

          <div className="suggested-questions">
            <span className="suggestion-label">TRY ASKING</span>

            <div className="suggestion-list">
              {suggestedQuestions.map((suggestion) => (
                <button
                  className="suggestion-chip"
                  type="button"
                  key={suggestion}
                  onClick={() => chooseSuggestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="workspace">
          <div className="workspace-heading">
            <div>
              <span className="section-kicker">LET'S GET STARTED</span>
              <h2>What are we learning today?</h2>
              <p className="workspace-subtitle">
                Choose your subject and ask your tutor anything.
              </p>
            </div>

            <span className="book-illustration" aria-hidden="true">
              📚
            </span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="selectors">
              <label className="field">
                <span>YOUR CLASS</span>

                <select
                  value={studentClass}
                  onChange={(event) => setStudentClass(event.target.value)}
                >
                  {Array.from({ length: 10 }, (_, index) => (
                    <option key={index + 1}>Class {index + 1}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>SUBJECT</span>

                <select
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                >
                  {subjects.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="section-divider" />

            <div className="upload-heading">
              <div>
                <h3>Bring your textbook</h3>
                <p>Upload a textbook page or PDF to ask a specific question.</p>
              </div>

              <span className="optional-label">OPTIONAL</span>
            </div>

            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              onChange={(event) => handleFile(event.target.files?.[0])}
              aria-label="Choose a textbook PDF or image"
            />

            <button
              className={`upload-zone ${file ? "has-file" : ""}`}
              type="button"
              onClick={() => fileInputRef.current?.click()}
            >
              <span className="upload-icon" aria-hidden="true">
                {file ? "✓" : "↑"}
              </span>

              <span className="upload-copy">
                <strong>
                  {file ? file.name : "Click to upload your textbook"}
                </strong>

                <small>
                  {file
                    ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Selected locally`
                    : "PDF or image · Maximum 10 MB"}
                </small>
              </span>

              <span className="browse-label">
                {file ? "CHANGE FILE" : "BROWSE FILES"}
              </span>
            </button>

            {fileError && (
              <p className="feedback error" role="alert">
                {fileError}
              </p>
            )}

            {file && (
              <button
                className="remove-file"
                type="button"
                onClick={() => {
                  setFile(null);

                  if (fileInputRef.current) {
                    fileInputRef.current.value = "";
                  }
                }}
              >
                Remove selected file
              </button>
            )}

            <div className="question-heading">
              <label htmlFor="student-question">What's on your mind?</label>

              <span>ASK ANY DOUBT</span>
            </div>

            <textarea
              id="student-question"
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                setAnswer("");
              }}
              placeholder="For example: Explain photosynthesis in simple words..."
              rows={4}
            />

            <div className="form-footer">
              <span>💡 There are no silly questions.</span>

              <button className="ask-button" type="submit">
                Ask your tutor
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </form>
        </section>

        {answer && (
          <section className="answer-card" aria-live="polite">
            <div className="answer-title">
              <span className="answer-icon" aria-hidden="true">
                ✦
              </span>

              <div>
                <span className="section-kicker">TUTOR RESPONSE</span>
                <h2>Let's work through this</h2>
              </div>
            </div>

            <p>{answer}</p>

            <div className="answer-meta">
              <span>{studentClass}</span>
              <span>{subject}</span>
              {file && <span>Document selected</span>}
            </div>

            <button className="reset-button" type="button" onClick={resetChat}>
              Start a new question
            </button>
          </section>
        )}

        <section className="learning-tips">
          <span className="tip-icon" aria-hidden="true">
            ✦
          </span>

          <div>
            <strong>A little tip for better learning</strong>
            <p>
              Include the question number or chapter name when asking about your
              textbook. This can help your tutor find the most relevant
              information.
            </p>
          </div>
        </section>

        <section className="feature-strip" aria-label="Learning features">
          <article className="feature-item">
            <span className="feature-icon purple">📖</span>
            <div>
              <strong>Textbook-based learning</strong>
              <p>Understand your lessons</p>
            </div>
          </article>

          <article className="feature-item">
            <span className="feature-icon blue">💬</span>
            <div>
              <strong>Ask any question</strong>
              <p>Learn at your own pace</p>
            </div>
          </article>

          <article className="feature-item">
            <span className="feature-icon mint">🎯</span>
            <div>
              <strong>Practice and revise</strong>
              <p>Build your confidence</p>
            </div>
          </article>
        </section>
      </main>

      <footer className="site-footer">
        <span>AI Textbook Tutor · Learn one question at a time.</span>
        <span>Made for curious minds ✨</span>
      </footer>
    </div>
  );
}

export default App;
