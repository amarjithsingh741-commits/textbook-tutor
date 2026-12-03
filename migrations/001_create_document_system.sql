
BEGIN;

-- 1. Browser-tab sessions
CREATE TABLE public.document_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    closed_at TIMESTAMPTZ,

    CONSTRAINT document_sessions_status_check
        CHECK (status IN ('active', 'expired', 'closed')),

    CONSTRAINT document_sessions_expiry_check
        CHECK (expires_at > created_at),

    CONSTRAINT document_sessions_closed_check
        CHECK (
            (status = 'closed' AND closed_at IS NOT NULL)
            OR
            (status <> 'closed' AND closed_at IS NULL)
        )
);

-- 2. Uploaded documents
CREATE TABLE public.documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL
        REFERENCES public.document_sessions(id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    file_hash VARCHAR(64),
    storage_path TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'uploaded',
    page_count INTEGER,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT documents_status_check
        CHECK (status IN ('uploaded', 'processing', 'completed', 'failed')),

    CONSTRAINT documents_file_size_check
        CHECK (file_size_bytes > 0),

    CONSTRAINT documents_page_count_check
        CHECK (page_count IS NULL OR page_count >= 0),

    CONSTRAINT documents_filename_check
        CHECK (LENGTH(TRIM(original_filename)) > 0),

    CONSTRAINT documents_storage_path_check
        CHECK (LENGTH(TRIM(storage_path)) > 0)
);

-- 3. Extracted text chunks
CREATE TABLE public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL
        REFERENCES public.documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    page_start INTEGER,
    page_end INTEGER,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    vector_id VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT document_chunks_index_unique
        UNIQUE (document_id, chunk_index),

    CONSTRAINT document_chunks_vector_unique
        UNIQUE (document_id, vector_id),

    CONSTRAINT document_chunks_index_check
        CHECK (chunk_index >= 0),

    CONSTRAINT document_chunks_page_check
        CHECK (
            (page_start IS NULL OR page_start > 0)
            AND
            (page_end IS NULL OR page_end > 0)
            AND
            (page_start IS NULL OR page_end IS NULL OR page_end >= page_start)
        )
);

-- 4. Extracted images
CREATE TABLE public.document_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL
        REFERENCES public.documents(id) ON DELETE CASCADE,
    image_index INTEGER NOT NULL,
    source_type VARCHAR(30) NOT NULL,
    page_number INTEGER,
    image_path TEXT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    width INTEGER,
    height INTEGER,
    image_hash VARCHAR(64),
    vector_id VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT document_images_index_unique
        UNIQUE (document_id, image_index),

    CONSTRAINT document_images_vector_unique
        UNIQUE (document_id, vector_id),

    CONSTRAINT document_images_source_check
        CHECK (source_type IN ('embedded_image', 'rendered_page')),

    CONSTRAINT document_images_index_check
        CHECK (image_index >= 0),

    CONSTRAINT document_images_page_check
        CHECK (page_number IS NULL OR page_number > 0),

    CONSTRAINT document_images_dimensions_check
        CHECK (
            (width IS NULL OR width > 0)
            AND
            (height IS NULL OR height > 0)
        ),

    CONSTRAINT document_images_path_check
        CHECK (LENGTH(TRIM(image_path)) > 0)
);

-- 5. Background processing jobs
CREATE TABLE public.processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL
        REFERENCES public.documents(id) ON DELETE CASCADE,
    job_type VARCHAR(40) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    locked_at TIMESTAMPTZ,
    worker_id VARCHAR(100),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT processing_jobs_status_check
        CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),

    CONSTRAINT processing_jobs_attempts_check
        CHECK (
            attempts >= 0
            AND max_attempts > 0
            AND attempts <= max_attempts
        )
);

-- Indexes for session and document lookups
CREATE INDEX idx_document_sessions_status_expiry
    ON public.document_sessions(status, expires_at);

CREATE INDEX idx_documents_session_created
    ON public.documents(session_id, created_at);

CREATE INDEX idx_documents_status_expiry
    ON public.documents(status, expires_at);

CREATE INDEX idx_document_chunks_document_page
    ON public.document_chunks(document_id, page_start);

CREATE INDEX idx_document_images_document_page
    ON public.document_images(document_id, page_number);

-- Efficient pending-job lookup
CREATE INDEX idx_processing_jobs_pending
    ON public.processing_jobs(available_at, created_at)
    WHERE status = 'pending';

CREATE INDEX idx_processing_jobs_document_created
    ON public.processing_jobs(document_id, created_at);

-- Enforce maximum of five documents per browser session.

CREATE OR REPLACE FUNCTION public.enforce_document_session_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_document_count INTEGER;
    session_is_active BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.session_id = OLD.session_id THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(NEW.session_id::TEXT, 0)
    );

    SELECT (status = 'active' AND expires_at > NOW())
    INTO session_is_active
    FROM public.document_sessions
    WHERE id = NEW.session_id;

    IF COALESCE(session_is_active, FALSE) = FALSE THEN
        RAISE EXCEPTION 'Document session is missing, expired, or closed';
    END IF;

    IF TG_OP = 'INSERT' THEN
        SELECT COUNT(*)
        INTO current_document_count
        FROM public.documents
        WHERE session_id = NEW.session_id;
    ELSE
        SELECT COUNT(*)
        INTO current_document_count
        FROM public.documents
        WHERE session_id = NEW.session_id
          AND id <> OLD.id;
    END IF;

    IF current_document_count >= 5 THEN
        RAISE EXCEPTION 'A browser session can contain a maximum of five documents';
    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER trg_enforce_document_session_limit
BEFORE INSERT OR UPDATE OF session_id
ON public.documents
FOR EACH ROW
EXECUTE FUNCTION public.enforce_document_session_limit();

COMMIT;
