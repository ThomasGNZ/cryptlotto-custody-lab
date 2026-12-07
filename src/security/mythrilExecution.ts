export interface MythrilExecutionInput {
  spawnErrorCode: string | null;
  exitCode: number | null;
  timedOut: boolean;
  parsed: boolean;
  hasIssuesArray: boolean;
  reportedError: boolean;
}

export function assessMythrilExecution(input: MythrilExecutionInput) {
  const expectedExit = input.exitCode === 0 || input.exitCode === 1; // Mythril uses 1 when it reports findings.
  const jsonValid = input.parsed && input.hasIssuesArray;
  const success = input.spawnErrorCode === null && expectedExit && jsonValid && !input.timedOut && !input.reportedError;
  const error = input.spawnErrorCode ?? (input.timedOut ? "EXECUTION_TIMEOUT" : input.reportedError ? "MYTHRIL_REPORTED_ERROR" : !expectedExit ? `UNEXPECTED_EXIT_${String(input.exitCode)}` : !jsonValid ? "INVALID_OR_MISSING_JSON" : null);
  return { json_valid: jsonValid, success, error };
}
