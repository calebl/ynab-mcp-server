/** Builds the shared MCP error-result shape used by tools. */
export function toolError(error: string) {
  return {
    content: [{
      type: "text" as const,
      text: JSON.stringify({ success: false, error }, null, 2),
    }],
    isError: true,
  };
}

/**
 * Extracts a meaningful error message from various error types,
 * including YNAB API error responses.
 */
export function getErrorMessage(error: unknown): string {
  // Handle standard Error objects
  if (error instanceof Error) {
    return error.message;
  }

  // Handle YNAB API error responses which have the structure:
  // { error: { id: '...', name: '...', detail: '...' } }
  if (
    typeof error === 'object' &&
    error !== null &&
    'error' in error &&
    typeof (error as any).error === 'object' &&
    (error as any).error !== null
  ) {
    const ynabError = (error as any).error;
    // YNAB answers a bad token with a bare "Unauthorized" detail, which reads
    // like a sign-in failure to the server's own client.
    if (String(ynabError.id) === '401' || ynabError.name === 'unauthorized') {
      return 'The YNAB API token was rejected (401 Unauthorized). Check that YNAB_API_TOKEN is a valid, unrevoked personal access token.';
    }
    if (ynabError.detail) {
      return ynabError.detail;
    }
    if (ynabError.name) {
      return ynabError.name;
    }
  }

  // Fallback: try to stringify the error
  try {
    const stringified = JSON.stringify(error);
    if (stringified !== '{}') {
      return stringified;
    }
  } catch {
    // Ignore stringify errors
  }

  return 'Unknown error occurred';
}
