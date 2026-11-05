package com.clinic.common.api;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.net.URI;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Central REST Controller Advice implementing RFC 7807 ProblemDetail.
 * Translates domain, security, and persistence exceptions into standardized, machine-readable errors.
 */
@RestControllerAdvice
public class ProblemDetailAdvice {

    private static final Logger log = LoggerFactory.getLogger(ProblemDetailAdvice.class);
    private static final String PROBLEM_BASE_URI = "https://clinic.example.com/errors/";

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidationException(MethodArgumentNotValidException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST,
            "One or more validation constraints failed."
        );
        problem.setTitle("Validation Failed");
        problem.setType(URI.create(PROBLEM_BASE_URI + "VALIDATION_FAILED"));
        problem.setProperty("errorCode", "VALIDATION_FAILED");
        problem.setProperty("timestamp", Instant.now());

        Map<String, String> invalidFields = new HashMap<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            invalidFields.put(fieldError.getField(), fieldError.getDefaultMessage());
        }
        problem.setProperty("invalidFields", invalidFields);
        return problem;
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ProblemDetail handleDataIntegrityViolation(DataIntegrityViolationException ex) {
        log.warn("Database constraint violation: {}", ex.getMessage());

        // Check if Postgres exclusion constraint for overlapping appointments was triggered
        if (ex.getMessage() != null && ex.getMessage().contains("no_overlapping_doctor_appointments")) {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.CONFLICT,
                "The requested appointment slot has already been booked by another patient."
            );
            problem.setTitle("Slot Already Booked");
            problem.setType(URI.create(PROBLEM_BASE_URI + "SLOT_ALREADY_BOOKED"));
            problem.setProperty("errorCode", "SLOT_ALREADY_BOOKED");
            problem.setProperty("timestamp", Instant.now());
            return problem;
        }

        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.CONFLICT,
            "A conflicting record or unique constraint violation occurred in the database."
        );
        problem.setTitle("Conflict");
        problem.setType(URI.create(PROBLEM_BASE_URI + "DATABASE_CONFLICT"));
        problem.setProperty("errorCode", "DATABASE_CONFLICT");
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        log.warn("Access denied: {}", ex.getMessage());
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.FORBIDDEN,
            "You do not possess the necessary role or ownership rights to access this resource."
        );
        problem.setTitle("Forbidden");
        problem.setType(URI.create(PROBLEM_BASE_URI + "ACCESS_DENIED"));
        problem.setProperty("errorCode", "ACCESS_DENIED");
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }

    @ExceptionHandler(AuthenticationException.class)
    public ProblemDetail handleAuthenticationException(AuthenticationException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.UNAUTHORIZED,
            "Valid JWT credentials are required to access this endpoint."
        );
        problem.setTitle("Unauthorized");
        problem.setType(URI.create(PROBLEM_BASE_URI + "UNAUTHORIZED"));
        problem.setProperty("errorCode", "UNAUTHORIZED");
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail handleIllegalArgument(IllegalArgumentException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST,
            ex.getMessage()
        );
        problem.setTitle("Bad Request");
        problem.setType(URI.create(PROBLEM_BASE_URI + "BAD_REQUEST"));
        problem.setProperty("errorCode", "BAD_REQUEST");
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleGenericException(Exception ex) {
        log.error("Unhandled internal server exception", ex);
        // GDPR & Security rule: Never expose internal stack traces or database details to clients
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.INTERNAL_SERVER_ERROR,
            "An unexpected server error occurred. Please contact clinic technical support."
        );
        problem.setTitle("Internal Server Error");
        problem.setType(URI.create(PROBLEM_BASE_URI + "INTERNAL_SERVER_ERROR"));
        problem.setProperty("errorCode", "INTERNAL_SERVER_ERROR");
        problem.setProperty("timestamp", Instant.now());
        return problem;
    }
}
