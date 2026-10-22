import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  BookOpen,
  Brain,
  History,
  Settings,
  Search,
  Bell,
  ChevronRight,
  Flame,
  Sparkles,
  Atom,
  Calculator,
  FlaskConical,
  Dna,
  ArrowUpRight,
  MessageCircle,
  GraduationCap,
  Menu,
  X,
  Upload,
  File,
  LoaderCircle,
  Target,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
  Unplug,
  Send,
} from "lucide-react";

const API_URL = "http://localhost:5000/api/questions/ask";

const navigation = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Ask & Learn", icon: MessageCircle },
  { label: "My Textbooks", icon: BookOpen },
  { label: "Practice & Revision", icon: Brain },
  { label: "Learning History", icon: History },
  { label: "Settings", icon: Settings },
];

const subjects = [
  {
    name: "Physical Science",
    subtitle: "Class 10",
    icon: Atom,
    color: "purple",
    chapters: "Your textbook",
  },
  {
    name: "Mathematics",
    subtitle: "Class 10",
    icon: Calculator,
    color: "blue",
    chapters: "Coming soon",
  },
  {
    name: "Biology",
    subtitle: "Class 10",
    icon: Dna,
    color: "green",
    chapters: "Coming soon",
  },
  {
    name: "Chemistry",
    subtitle: "Class 10",
    icon: FlaskConical,
    color: "orange",
    chapters: "Coming soon",
  },
];

function App() {
  const [activePage, setActivePage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // BYOK: the key remains in React memory for this active app session.
  const [userApiKey, setUserApiKey] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyNotice, setKeyNotice] = useState("");
  const [keyStatus, setKeyStatus] = useState("disconnected");

  const [question, setQuestion] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("Physical Science");
  const [selectedClass, setSelectedClass] = useState("10");
  const [selectedBoard, setSelectedBoard] = useState("Telangana State Board");

  const [selectedFile, setSelectedFile] = useState(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState("");

  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState([]);
  const [imageCandidates, setImageCandidates] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [requestNotice, setRequestNotice] = useState("");

  useEffect(() => {
    return () => {
      if (filePreviewUrl) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

  const connected = Boolean(userApiKey);

  function navigate(page) {
    setActivePage(page);
    setSidebarOpen(false);
  }

  function saveApiKey() {
    const cleanKey = keyInput.trim();

    if (!cleanKey) {
      setKeyNotice("Please enter your Gemini API key.");
      setKeyStatus("disconnected");
      return;
    }

    if (cleanKey.length > 500) {
      setKeyNotice("The API key appears to be too long.");
      return;
    }

    setUserApiKey(cleanKey);
    setKeyInput("");
    setShowKey(false);
    setKeyStatus("connected");
    setKeyNotice(
      "Key added for this session. It will be checked when you ask a question.",
    );
  }

  function disconnectApiKey() {
    setUserApiKey("");
    setKeyInput("");
    setShowKey(false);
    setKeyStatus("disconnected");
    setKeyNotice("Your API key has been disconnected.");
  }

  async function askQuestion(event) {
    event?.preventDefault();

    if (isLoading) return;

    setRequestError("");
    setRequestNotice("");
    setAnswer("");
    setSources([]);
    setImageCandidates([]);

    if (!question.trim()) {
      setRequestError("Please enter a question before submitting.");
      return;
    }

    if (question.trim().length > 2000) {
      setRequestError("Your question must be 2000 characters or fewer.");
      return;
    }

    if (!userApiKey) {
      setRequestError(
        "Connect your own Gemini API key in Settings before asking a question.",
      );
      setActivePage("Settings");
      setKeyNotice(
        "Your Gemini API key is required. Follow the setup guide to get one.",
      );
      return;
    }

    if (selectedFile) {
      setRequestNotice(
        "Your file is selected, but uploads are not connected yet. " +
          "Only your typed question will be submitted.",
      );
    }

    setIsLoading(true);

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question: question.trim(),
          apiKey: userApiKey,
          subject: selectedSubject,
          className: selectedClass,
          board: selectedBoard,
        }),
      });

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error(
          "The server returned an unexpected response. Please try again.",
        );
      }

      if (!response.ok || data.success === false) {
        if (
          data.code === "INVALID_API_KEY" ||
          data.code === "API_KEY_REQUIRED"
        ) {
          setKeyNotice(
            "Your Gemini API key was rejected or is missing. Check it in Settings.",
          );
        }

        if (response.status === 429) {
          throw new Error(
            "The request limit was reached. Check your Gemini API quota and try again later.",
          );
        }

        throw new Error(
          data.message || "Unable to answer your question. Please try again.",
        );
      }

      setAnswer(data.answer || "No answer was returned.");
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setImageCandidates(
        Array.isArray(data.imageCandidates) ? data.imageCandidates : [],
      );
      setRequestNotice("Your explanation is ready.");
    } catch (error) {
      setRequestError(
        error.message ||
          "Could not connect to the server. Please check your connection and try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    setRequestError("");
    setRequestNotice("");

    if (!allowedTypes.includes(file.type)) {
      setRequestError("Choose a PDF, JPG, PNG, or WebP file.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    if (file.size === 0) {
      setRequestError("This file is empty. Please choose another file.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setRequestError("The file must be 10 MB or smaller.");
      event.target.value = "";
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  }

  function renderSettings() {
    return (
      <div className="page-content">
        <div className="page-heading">
          <div>
            <span className="eyebrow">PERSONAL CONFIGURATION</span>
            <h1>Settings</h1>
            <p>
              Connect your own AI provider to generate textbook explanations
              using your own API quota.
            </p>
          </div>
        </div>

        <section className="settings-card">
          <div className="settings-card-heading">
            <div className="feature-icon purple">
              <KeyRound size={23} />
            </div>
            <div>
              <h2>AI provider and API key</h2>
              <p>Bring Your Own Key (BYOK)</p>
            </div>
            <span
              className={`connection-badge ${connected ? "connected" : ""}`}
            >
              {connected ? "Connected" : "Not connected"}
            </span>
          </div>

          <div className="settings-divider" />

          <label className="field-label" htmlFor="provider">
            AI provider
          </label>
          <select
            id="provider"
            className="form-control"
            value="gemini"
            disabled
          >
            <option value="gemini">Google Gemini</option>
          </select>

          <p className="field-help">
            Ask up to 2,000 characters. You can attach a textbook PDF or image
            for the upcoming upload-preview feature.
          </p>

          <label className="field-label" htmlFor="api-key">
            Your Gemini API key
          </label>

          <div className="api-key-input">
            <input
              id="api-key"
              type={showKey ? "text" : "password"}
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder={
                connected
                  ? "Enter a replacement key"
                  : "Paste your Gemini API key"
              }
              autoComplete="off"
              spellCheck="false"
            />

            <button
              type="button"
              className="icon-button"
              onClick={() => setShowKey((previous) => !previous)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
            >
              {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <div className="settings-actions">
            <button
              type="button"
              className="primary-button"
              onClick={saveApiKey}
            >
              <ShieldCheck size={17} />
              {connected ? "Replace key" : "Use this key"}
            </button>

            {connected && (
              <button
                type="button"
                className="secondary-button"
                onClick={disconnectApiKey}
              >
                <Unplug size={17} />
                Disconnect
              </button>
            )}
          </div>

          {keyNotice && (
            <div
              className={`inline-notice ${
                keyStatus === "connected" ? "success-notice" : ""
              }`}
              role="status"
            >
              {keyStatus === "connected" ? (
                <CheckCircle2 size={18} />
              ) : (
                <AlertCircle size={18} />
              )}
              <span>{keyNotice}</span>
            </div>
          )}

          <div className="security-note">
            <ShieldCheck size={21} />
            <div>
              <h3>How to get your Gemini API key</h3>

              <p>
                Follow these simple steps to connect your own AI key to Drona.
              </p>

              <ol>
                <li>
                  Open{" "}
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google AI Studio
                  </a>{" "}
                  and sign in with your Google account.
                </li>
                <li>
                  Click <strong>Create API key</strong> and select a project if
                  prompted.
                </li>
                <li>Copy your generated API key and keep it private.</li>
                <li>
                  Return to Drona, paste the key into the input above, and click{" "}
                  <strong>Use this key</strong>.
                </li>
              </ol>

              <p className="api-key-help">
                Google manages API availability, quotas, and any applicable
                billing. Check your account's limits before use.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  function renderAskPage() {
    return (
      <div className="page-content">
        <div className="page-heading">
          <div>
            <span className="eyebrow">YOUR PERSONAL STUDY SPACE</span>
            <h1>Ask & Learn</h1>
            <p>
              Ask questions and explore explanations grounded in your available
              textbook content.
            </p>
          </div>
        </div>

        <section className="ask-workspace">
          <div className="curriculum-grid">
            <div>
              <label className="field-label" htmlFor="board">
                Board
              </label>
              <select
                id="board"
                className="form-control"
                value={selectedBoard}
                onChange={(event) => setSelectedBoard(event.target.value)}
              >
                <option>Telangana State Board</option>
                <option>NCERT / CBSE</option>
                <option>Andhra Pradesh State Board</option>
              </select>
              <p className="field-help">
                Other boards are target curricula, not confirmation that their
                textbooks are indexed.
              </p>
            </div>

            <div>
              <label className="field-label" htmlFor="class-select">
                Class
              </label>
              <select
                id="class-select"
                className="form-control"
                value={selectedClass}
                onChange={(event) => setSelectedClass(event.target.value)}
              >
                {Array.from({ length: 10 }, (_, index) => (
                  <option key={index + 1} value={String(index + 1)}>
                    Class {index + 1}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label" htmlFor="subject">
                Subject
              </label>
              <select
                id="subject"
                className="form-control"
                value={selectedSubject}
                onChange={(event) => setSelectedSubject(event.target.value)}
              >
                <option>Physical Science</option>
                <option>Mathematics</option>
                <option>Biology</option>
                <option>Chemistry</option>
              </select>
            </div>
          </div>

          <div className="question-composer">
            <div className="composer-heading">
              <Sparkles size={20} />
              <strong>What would you like to understand?</strong>
            </div>

            <form onSubmit={askQuestion}>
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask anything about your lesson... For example, explain how a convex lens forms an image."
                rows={8}
                maxLength={2000}
                aria-label="Enter your textbook question"
              />

              <div className="question-input-meta">
                <p className="field-help">
                  Be specific to get a clearer explanation.
                </p>
                <span className="character-count" aria-live="polite">
                  {question.length} / 2000
                </span>
              </div>

              <div className="composer-footer">
                <div className="upload-control">
                  <label className="secondary-button upload-button">
                    <Upload size={17} />
                    Attach file
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={handleFileChange}
                      hidden
                    />
                  </label>

                  {selectedFile && (
                    <div className="selected-file-preview">
                      <div className="file-preview-visual">
                        {selectedFile.type.startsWith("image/") ? (
                          <img
                            src={filePreviewUrl}
                            alt={`Preview of ${selectedFile.name}`}
                            className="file-preview-image"
                          />
                        ) : (
                          <File size={32} />
                        )}
                      </div>

                      <div className="file-preview-details">
                        <strong title={selectedFile.name}>
                          {selectedFile.name}
                        </strong>
                        <span>
                          {selectedFile.type === "application/pdf"
                            ? "PDF document"
                            : "Image"}
                          {" · "}
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                        </span>
                        {selectedFile.type === "application/pdf" && (
                          <a
                            href={filePreviewUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open PDF preview
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        className="remove-file"
                        onClick={() => {
                          if (filePreviewUrl)
                            URL.revokeObjectURL(filePreviewUrl);
                          setFilePreviewUrl("");
                          setSelectedFile(null);
                          setRequestError("");
                        }}
                        aria-label="Remove selected file"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={isLoading || !question.trim()}
                >
                  {isLoading ? (
                    <>
                      <LoaderCircle className="spin" size={17} />
                      Thinking...
                    </>
                  ) : (
                    <>
                      Ask question
                      <Send size={16} />
                    </>
                  )}
                </button>
              </div>
            </form>

            <p className="field-help">
              Ask up to 8,000 characters. You can attach a textbook PDF or image
              for the upcoming upload-preview feature.
            </p>
          </div>

          {requestNotice && (
            <div className="inline-notice">
              <AlertCircle size={18} />
              <span>{requestNotice}</span>
            </div>
          )}

          {requestError && (
            <div className="inline-notice error-notice" role="alert">
              <AlertCircle size={18} />
              <span>{requestError}</span>
            </div>
          )}

          {answer && (
            <section className="answer-card">
              <div className="answer-heading">
                <div className="feature-icon green">
                  <Sparkles size={21} />
                </div>
                <div>
                  <h2>Your explanation</h2>
                  <p>Generated from the retrieved textbook passages</p>
                </div>
              </div>

              <div className="answer-text">{answer}</div>

              {imageCandidates.length > 0 && (
                <div className="textbook-images-section">
                  <h3>
                    <BookOpen size={18} />
                    Related textbook images
                  </h3>

                  <div className="textbook-images-grid">
                    {imageCandidates.map((image, index) => {
                      const imageUrl = image.imageUrl
                        ? new URL(image.imageUrl, "http://localhost:5000").href
                        : "";

                      return (
                        <figure
                          className="textbook-image-item"
                          key={image.imageId ?? index}
                        >
                          {imageUrl && (
                            <img
                              src={imageUrl}
                              alt={`Related textbook illustration ${index + 1}`}
                              loading="lazy"
                              onError={(event) => {
                                console.error(
                                  "Failed to load image:",
                                  imageUrl,
                                );
                                event.currentTarget.style.display = "none";
                              }}
                            />
                          )}

                          <figcaption>
                            Textbook illustration {index + 1}
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                </div>
              )}

              {sources.length > 0 && (
                <div className="sources-section">
                  <h3>
                    <BookOpen size={18} />
                    Retrieved textbook sources
                  </h3>

                  {sources.map((source, index) => (
                    <article className="source-item" key={source.id ?? index}>
                      <div className="source-number">{index + 1}</div>
                      <div className="source-content">
                        <strong>{source.chapter || "Textbook passage"}</strong>
                        <p>
                          {source.board || "Board not specified"}
                          {" · "}
                          {source.classNumber
                            ? `Class ${source.classNumber}`
                            : "Class not specified"}
                          {" · "}
                          {source.subject || "Subject not specified"}
                        </p>
                        <p>
                          Printed page: {source.printedPage ?? "Unknown"}
                          {" · "}
                          PDF page: {source.pdfPage ?? "Unknown"}
                        </p>
                        <div>{source.content}</div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </section>
      </div>
    );
  }

  function renderDashboard() {
    return (
      <div className="page-content">
        <div className="welcome-banner">
          <div>
            <span className="eyebrow">YOUR LEARNING JOURNEY</span>
            <h1>
              Welcome back, learner! <span>✦</span>
            </h1>
            <p>
              Ready to understand something new today? Your next discovery
              starts with a question.
            </p>
            <button
              className="primary-button"
              onClick={() => navigate("Ask & Learn")}
            >
              Ask your textbook
              <ArrowUpRight size={17} />
            </button>
          </div>
          <div className="welcome-art">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-book">
              <BookOpen size={60} />
              <Sparkles size={23} className="art-sparkle" />
            </div>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon purple">
              <MessageCircle />
            </div>
            <span>Questions asked</span>
            <strong>Start learning</strong>
            <small>Your progress begins here</small>
          </div>
          <div className="stat-card">
            <div className="stat-icon orange">
              <Flame />
            </div>
            <span>Learning streak</span>
            <strong>Build your habit</strong>
            <small>Practice a little every day</small>
          </div>
          <div className="stat-card">
            <div className="stat-icon blue">
              <Target />
            </div>
            <span>Learning goal</span>
            <strong>One question today</strong>
            <small>Small steps make progress</small>
          </div>
        </div>

        <div className="section-heading">
          <div>
            <h2>Explore your subjects</h2>
            <p>Choose a subject to start exploring.</p>
          </div>
          <button
            className="text-button"
            onClick={() => navigate("My Textbooks")}
          >
            View textbooks <ChevronRight size={16} />
          </button>
        </div>

        <div className="subject-grid">
          {subjects.map((subject) => {
            const Icon = subject.icon;

            return (
              <button
                className="subject-card"
                key={subject.name}
                onClick={() => {
                  setSelectedSubject(subject.name);
                  navigate("Ask & Learn");
                }}
              >
                <div className={`subject-icon ${subject.color}`}>
                  <Icon size={25} />
                </div>
                <h3>{subject.name}</h3>
                <p>{subject.subtitle}</p>
                <span>{subject.chapters}</span>
                <ChevronRight className="subject-arrow" size={18} />
              </button>
            );
          })}
        </div>

        <div className="section-heading">
          <div>
            <h2>Quick start</h2>
            <p>Make the most of your learning space.</p>
          </div>
        </div>

        <div className="quick-start-grid">
          <button
            className="quick-start-card"
            onClick={() => navigate("Ask & Learn")}
          >
            <div className="feature-icon purple">
              <Brain />
            </div>
            <div>
              <h3>Ask a question</h3>
              <p>Get an explanation grounded in retrieved textbook content.</p>
            </div>
            <ChevronRight />
          </button>

          <button
            className="quick-start-card"
            onClick={() => navigate("Settings")}
          >
            <div className="feature-icon blue">
              <KeyRound />
            </div>
            <div>
              <h3>Connect your AI key</h3>
              <p>Configure your own Gemini API key for answer generation.</p>
            </div>
            <ChevronRight />
          </button>
        </div>
      </div>
    );
  }

  function renderPlaceholder(title, description, Icon) {
    return (
      <div className="page-content">
        <div className="page-heading">
          <div>
            <span className="eyebrow">YOUR LEARNING SPACE</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>

        <section className="settings-card empty-state">
          <div className="feature-icon purple">
            <Icon size={30} />
          </div>
          <h2>This section is ready to build</h2>
          <p>
            We'll connect this section to your textbook metadata and learning
            APIs in a later step.
          </p>
          <button
            className="primary-button"
            onClick={() => navigate("Ask & Learn")}
          >
            Go to Ask & Learn
            <ChevronRight size={17} />
          </button>
        </section>
      </div>
    );
  }

  // ADD THE NEW FUNCTION HERE

  // Paste the complete practice quiz function here

  function PracticePage({ apiKey }) {
    const [subject, setSubject] = useState("Physical Science");
    const [chapter, setChapter] = useState("Electric Current");
    const [difficulty, setDifficulty] = useState("Easy");
    const [count, setCount] = useState("5");

    const [questions, setQuestions] = useState([]);
    const [questionIndex, setQuestionIndex] = useState(0);
    const [answers, setAnswers] = useState({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [submitted, setSubmitted] = useState(false);
    const [reviewMode, setReviewMode] = useState(false);

    const score = questions.reduce(
      (total, question, index) =>
        total + (answers[index] === question.answer ? 1 : 0),
      0,
    );

    const wrongIndexes = questions
      .map((question, index) => ({ question, index }))
      .filter(({ question, index }) => answers[index] !== question.answer)
      .map(({ index }) => index);

    const currentQuestion = questions[questionIndex];

    async function generateQuestions() {
      setError("");
      setNotice("");
      setQuestions([]);
      setAnswers({});
      setQuestionIndex(0);
      setSubmitted(false);
      setReviewMode(false);

      if (!apiKey?.trim()) {
        setError(
          "Please connect your Gemini API key in Settings before generating questions.",
        );
        return;
      }

      if (!subject.trim() || !chapter.trim()) {
        setError("Please enter a subject and chapter.");
        return;
      }

      setLoading(true);

      try {
        const response = await fetch(
          "http://localhost:5000/api/questions/practice/generate",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              subject: subject.trim(),
              chapter: chapter.trim(),
              difficulty,
              count: Number(count),
              apiKey: apiKey.trim(),
            }),
          },
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to generate practice questions.",
          );
        }

        if (!Array.isArray(data.questions) || data.questions.length === 0) {
          setNotice(
            data.message ||
              "No questions were generated. Try another topic or chapter.",
          );
          return;
        }

        setQuestions(data.questions);
        setNotice(`${data.questions.length} questions generated successfully.`);
      } catch (err) {
        setError(
          err.message ||
            "Unable to connect to the backend. Check that your server is running.",
        );
      } finally {
        setLoading(false);
      }
    }

    function goToNextQuestion() {
      if (reviewMode) {
        const currentPosition = wrongIndexes.indexOf(questionIndex);
        const nextIndex = wrongIndexes[currentPosition + 1];

        if (nextIndex !== undefined) {
          setQuestionIndex(nextIndex);
        } else {
          setReviewMode(false);
          setSubmitted(true);
          setQuestionIndex(0);
          setNotice("You've finished reviewing your mistakes.");
        }

        return;
      }

      if (questionIndex < questions.length - 1) {
        setQuestionIndex((previous) => previous + 1);
      } else {
        setSubmitted(true);
      }
    }

    return (
      <div className="page-content practice-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">LEARN BY PRACTISING</span>
            <h1>Practice &amp; Revision</h1>
            <p>
              Generate textbook-based questions, test your knowledge, and revise
              important concepts.
            </p>
          </div>
        </div>

        <section className="practice-setup">
          <div className="practice-setup-heading">
            <div>
              <h2>Set up your practice</h2>
              <p>Choose a subject, chapter, and difficulty.</p>
            </div>
            <span className="practice-badge">CLASS 10</span>
          </div>

          <div className="practice-filters">
            <div>
              <label htmlFor="practice-subject">Subject</label>
              <select
                id="practice-subject"
                value={subject}
                disabled={loading}
                onChange={(event) => {
                  setSubject(event.target.value);
                  setChapter(
                    event.target.value === "Physical Science"
                      ? "Electric Current"
                      : "",
                  );
                }}
              >
                <option value="Physical Science">Physical Science</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Biology">Biology</option>
              </select>
            </div>

            <div>
              <label htmlFor="practice-chapter">Chapter or topic</label>
              <input
                id="practice-chapter"
                type="text"
                value={chapter}
                disabled={loading}
                placeholder="e.g. Electric Current"
                onChange={(event) => setChapter(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="practice-difficulty">Difficulty</label>
              <select
                id="practice-difficulty"
                value={difficulty}
                disabled={loading}
                onChange={(event) => setDifficulty(event.target.value)}
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>

            <div>
              <label htmlFor="practice-count">Number of questions</label>
              <select
                id="practice-count"
                value={count}
                disabled={loading}
                onChange={(event) => setCount(event.target.value)}
              >
                <option value="3">3 questions</option>
                <option value="5">5 questions</option>
                <option value="8">8 questions</option>
                <option value="10">10 questions</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={generateQuestions}
            disabled={loading}
          >
            {loading ? "Generating questions..." : "Generate Questions"}
          </button>

          {loading && (
            <p role="status" aria-live="polite">
              Searching your textbook and generating questions with AI...
            </p>
          )}

          {error && (
            <p className="practice-error" role="alert">
              {error}
            </p>
          )}

          {notice && (
            <p className="practice-notice" role="status">
              {notice}
            </p>
          )}
        </section>

        {questions.length > 0 && submitted && !reviewMode && (
          <section className="practice-quiz-card practice-results">
            <div className="practice-result-symbol">
              {score === questions.length ? "✓" : "★"}
            </div>

            <span className="eyebrow">PRACTICE COMPLETED</span>
            <h2>Your results</h2>

            <div className="practice-score">
              {score}
              <span> / {questions.length}</span>
            </div>

            <p>You scored {Math.round((score / questions.length) * 100)}%.</p>

            <div className="practice-result-stats">
              <div>
                <strong>{score}</strong>
                <span>Correct</span>
              </div>
              <div>
                <strong>{questions.length - score}</strong>
                <span>Incorrect</span>
              </div>
            </div>

            <div className="practice-result-actions">
              {wrongIndexes.length > 0 && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={startReview}
                >
                  Review mistakes
                </button>
              )}

              <button
                type="button"
                className="primary-button"
                onClick={resetQuiz}
              >
                Try again
              </button>
            </div>
          </section>
        )}

        {currentQuestion && (!submitted || reviewMode) && (
          <section className="practice-quiz-card">
            <div className="practice-question-meta">
              <span>
                {reviewMode
                  ? `REVIEW ${wrongIndexes.indexOf(questionIndex) + 1} OF ${wrongIndexes.length}`
                  : `QUESTION ${questionIndex + 1} OF ${questions.length}`}
              </span>

              <span
                className={`difficulty-label ${(
                  currentQuestion.difficulty || difficulty
                ).toLowerCase()}`}
              >
                {currentQuestion.difficulty || difficulty}
              </span>
            </div>

            <div className="practice-progress-track">
              <div
                style={{
                  width: `${((questionIndex + 1) / questions.length) * 100}%`,
                }}
              />
            </div>

            <h2>{currentQuestion.question}</h2>

            <div className="practice-answer-options">
              {currentQuestion.options.map((option, index) => {
                const selected = answers[questionIndex] === index;
                const answered = answers[questionIndex] !== undefined;

                let stateClass = selected ? "selected" : "";

                if (answered && index === currentQuestion.answer) {
                  stateClass = "correct";
                } else if (answered && selected) {
                  stateClass = "incorrect";
                }

                return (
                  <button
                    key={`${questionIndex}-${index}`}
                    type="button"
                    className={`practice-answer-option ${stateClass}`}
                    disabled={answered}
                    onClick={() =>
                      setAnswers((previous) => ({
                        ...previous,
                        [questionIndex]: index,
                      }))
                    }
                  >
                    <span className="practice-option-letter">
                      {String.fromCharCode(65 + index)}
                    </span>

                    <span>{option}</span>

                    {answered && index === currentQuestion.answer && (
                      <span className="answer-status">✓</span>
                    )}
                  </button>
                );
              })}
            </div>

            {answers[questionIndex] !== undefined && (
              <div className="practice-feedback">
                <strong>
                  {answers[questionIndex] === currentQuestion.answer
                    ? "Correct answer!"
                    : "Let's learn from this"}
                </strong>
                <p>{currentQuestion.explanation}</p>
              </div>
            )}

            <div className="practice-quiz-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={
                  reviewMode
                    ? wrongIndexes.indexOf(questionIndex) === 0
                    : questionIndex === 0
                }
                onClick={() => {
                  if (reviewMode) {
                    const position = wrongIndexes.indexOf(questionIndex);
                    if (position > 0) {
                      setQuestionIndex(wrongIndexes[position - 1]);
                    }
                  } else {
                    setQuestionIndex((previous) => previous - 1);
                  }
                }}
              >
                Previous
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={answers[questionIndex] === undefined}
                onClick={goToNextQuestion}
              >
                {reviewMode
                  ? wrongIndexes.indexOf(questionIndex) ===
                    wrongIndexes.length - 1
                    ? "Finish review"
                    : "Next mistake"
                  : questionIndex === questions.length - 1
                    ? "Finish practice"
                    : "Next question"}
              </button>
            </div>
          </section>
        )}

        <p className="practice-disclaimer">
          Questions are AI-generated using retrieved textbook passages. Review
          the explanations carefully.
        </p>
      </div>
    );
  }

  function resetQuiz() {
    setQuestionIndex(0);
    setAnswers({});
    setSubmitted(false);
    setReviewMode(false);
  }

  function startReview() {
    const wrongIndex = questions.findIndex(
      (item, index) => answers[index] !== item.answer,
    );

    if (wrongIndex !== -1) {
      setQuestionIndex(wrongIndex);
      setReviewMode(true);
    }

    const isReviewing = reviewMode && submitted;
    const reviewQuestions = questions.filter(
      (item, index) => answers[index] !== item.answer,
    );

    const displayedQuestion = isReviewing
      ? reviewQuestions[
          questions
            .slice(0, questionIndex)
            .filter((item, index) => answers[index] !== item.answer).length
        ]
      : currentQuestion;

    return (
      <div className="page-content practice-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">LEARN BY PRACTISING</span>
            <h1>Practice &amp; Revision</h1>
            <p>
              Test your knowledge, understand mistakes, and improve your score.
            </p>
          </div>
        </div>

        <section className="practice-setup">
          <div className="practice-setup-heading">
            <div>
              <h2>Set up your practice</h2>
              <p>Choose what you want to revise.</p>
            </div>
            <span className="practice-badge">CLASS 10</span>
          </div>

          <div className="practice-filters">
            <div>
              <label htmlFor="practice-subject">Subject</label>
              <select
                id="practice-subject"
                value={subject}
                onChange={changeSubject}
              >
                <option>Physical Science</option>
                <option>Mathematics</option>
                <option>Biology</option>
              </select>
            </div>

            <div>
              <label htmlFor="practice-chapter">Chapter</label>
              <select
                id="practice-chapter"
                value={chapter}
                onChange={(event) => {
                  setChapter(event.target.value);
                  resetQuiz();
                }}
              >
                {availableChapters.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="practice-difficulty">Difficulty</label>
              <select
                id="practice-difficulty"
                value={difficulty}
                onChange={(event) => {
                  setDifficulty(event.target.value);
                  resetQuiz();
                }}
              >
                <option value="All">All levels</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
          </div>
        </section>

        {questions.length === 0 ? (
          <section className="practice-quiz-card">
            <h2>No questions available yet</h2>
            <p>
              There are no sample questions for this combination. Choose another
              subject or difficulty.
            </p>
          </section>
        ) : submitted && !reviewMode ? (
          <section className="practice-quiz-card practice-results">
            <div className="practice-result-symbol">✓</div>
            <span className="eyebrow">PRACTICE COMPLETED</span>
            <h2>Your results</h2>

            <div className="practice-score">
              {score}
              <span> / {questions.length}</span>
            </div>

            <p>You scored {Math.round((score / questions.length) * 100)}%.</p>

            <div className="practice-result-stats">
              <div>
                <strong>{score}</strong>
                <span>Correct</span>
              </div>
              <div>
                <strong>{questions.length - score}</strong>
                <span>To revise</span>
              </div>
            </div>

            <div className="practice-result-actions">
              {score < questions.length && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={startReview}
                >
                  Review mistakes
                </button>
              )}
              <button
                type="button"
                className="primary-button"
                onClick={resetQuiz}
              >
                Try again
              </button>
            </div>
          </section>
        ) : (
          <section className="practice-quiz-card">
            <div className="practice-question-meta">
              <span>
                {reviewMode
                  ? "REVISION"
                  : `QUESTION ${questionIndex + 1} OF ${questions.length}`}
              </span>
              <span
                className={`difficulty-label ${currentQuestion?.difficulty.toLowerCase()}`}
              >
                {currentQuestion?.difficulty}
              </span>
            </div>

            <div className="practice-progress-track">
              <div
                style={{
                  width: `${((questionIndex + 1) / questions.length) * 100}%`,
                }}
              />
            </div>

            <h2>{currentQuestion?.question}</h2>

            <div className="practice-answer-options">
              {currentQuestion?.options.map((option, index) => {
                const selected = answers[questionIndex] === index;
                const showFeedback = answers[questionIndex] !== undefined;

                let stateClass = selected ? "selected" : "";

                if (showFeedback && index === currentQuestion.answer) {
                  stateClass = "correct";
                } else if (showFeedback && selected) {
                  stateClass = "incorrect";
                }

                return (
                  <button
                    key={option}
                    type="button"
                    className={`practice-answer-option ${stateClass}`}
                    disabled={showFeedback}
                    onClick={() =>
                      setAnswers((previous) => ({
                        ...previous,
                        [questionIndex]: index,
                      }))
                    }
                  >
                    <span className="practice-option-letter">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span>{option}</span>
                    {showFeedback && index === currentQuestion.answer && (
                      <span className="answer-status">✓</span>
                    )}
                  </button>
                );
              })}
            </div>

            {answers[questionIndex] !== undefined && (
              <div className="practice-feedback">
                <strong>
                  {answers[questionIndex] === currentQuestion.answer
                    ? "Correct answer!"
                    : "Let's learn from this"}
                </strong>
                <p>{currentQuestion.explanation}</p>
              </div>
            )}

            <div className="practice-quiz-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={questionIndex === 0}
                onClick={() => setQuestionIndex((previous) => previous - 1)}
              >
                Previous
              </button>

              <button
                type="button"
                className="primary-button"
                disabled={answers[questionIndex] === undefined}
                onClick={() => {
                  if (questionIndex < questions.length - 1) {
                    setQuestionIndex((previous) => previous + 1);
                  } else {
                    setSubmitted(true);
                    setReviewMode(false);
                  }
                }}
              >
                {questionIndex === questions.length - 1
                  ? "Finish practice"
                  : "Next question"}
              </button>
            </div>
          </section>
        )}

        <p className="practice-disclaimer">
          Sample questions for frontend testing. These are not yet generated
          from your uploaded textbook.
        </p>
      </div>
    );
  }

  function renderPage() {
    if (activePage === "Settings") return renderSettings();
    if (activePage === "Ask & Learn") return renderAskPage();
    if (activePage === "Dashboard") return renderDashboard();

    if (activePage === "My Textbooks") {
      return renderPlaceholder(
        "My Textbooks",
        "Explore your available textbooks and curriculum.",
        BookOpen,
      );
    }

    if (activePage === "Practice & Revision") {
      return <PracticePage apiKey={userApiKey} />;
    }

    return renderPlaceholder(
      "Learning History",
      "Your learning history will appear here when history storage is implemented.",
      History,
    );
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <GraduationCap size={25} />
          </div>
          <div className="brand-name">
            <strong>Textbook Tutor</strong>
            <span>LEARN WITH CONFIDENCE</span>
          </div>
          <button
            className="mobile-close icon-button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-label">YOUR WORKSPACE</div>

        <nav className="sidebar-nav">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.label}
                className={`nav-item ${
                  activePage === item.label ? "active" : ""
                }`}
                onClick={() => navigate(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {activePage === item.label && (
                  <span className="nav-active-indicator" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-sparkle">
              <Sparkles size={18} />
            </div>
            <strong>Keep exploring!</strong>
            <p>Every question is an opportunity to learn.</p>
            <button onClick={() => navigate("Ask & Learn")}>
              Start learning <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="profile-row">
            <div className="profile-avatar">S</div>
            <div className="profile-info">
              <strong>Student</strong>
              <span>{connected ? "AI key connected" : "Learner account"}</span>
            </div>
            <button
              className="icon-button"
              onClick={() => navigate("Settings")}
              aria-label="Open settings"
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu icon-button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={15} />
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="search-box">
              <Search size={17} />
              <input
                aria-label="Search"
                placeholder="Search your workspace..."
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    navigate("My Textbooks");
                  }
                }}
              />
              <kbd>⌘ K</kbd>
            </div>

            <button
              className="notification-button icon-button"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell size={19} />
              <span />
            </button>

            <button
              className={`topbar-key ${connected ? "key-connected" : ""}`}
              onClick={() => navigate("Settings")}
              title="Configure your AI API key"
            >
              <KeyRound size={16} />
              {connected ? "AI connected" : "Connect AI"}
            </button>
          </div>
        </header>

        {renderPage()}

        <footer className="app-footer">
          <span>AI Textbook Tutor</span>
          <span>Learn one question at a time.</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
