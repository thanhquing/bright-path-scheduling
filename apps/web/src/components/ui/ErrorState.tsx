import { Button } from "./Button";

interface ErrorStateProps {
  message: string;
  requestId?: string | undefined;
  onRetry?: () => void;
}

export function ErrorState({ message, requestId, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-6 text-center">
      <p className="font-medium text-red-800">{message}</p>
      {requestId ? <p className="mt-1 text-xs text-red-700">Reference: {requestId}</p> : null}
      {onRetry ? (
        <Button variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
