import type { Instrumentation } from "next";
import { reportError } from "@/lib/error-reporting";

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  reportError("UNHANDLED_REQUEST_ERROR", error, {
    routePattern: context.routePath,
    method: request.method,
    operation: context.routeType,
  });
};
