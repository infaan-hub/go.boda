"use client";

import { Check } from "lucide-react";
import * as React from "react";
import { dynaura } from "dynaura";
import { cn } from "./utils";

export type ConfirmationInput = "keyboard" | "pointer";
export type UndoInteraction = ConfirmationInput;

type HoldStatus = "confirmed" | "holding" | "idle";

export type HoldToConfirmButtonProps = Omit<
  React.ComponentPropsWithoutRef<"button">,
  "children" | "onClick"
> & {
  children?: React.ReactNode;
  confirmedContent?: React.ReactNode;
  duration?: number;
  onConfirm: (input: ConfirmationInput) => void;
  resetAfter?: number;
};

export function HoldToConfirmButton({
  children = "Hold to confirm",
  className,
  confirmedContent,
  disabled,
  duration = 1600,
  onConfirm,
  resetAfter = 1800,
  ...buttonProps
}: HoldToConfirmButtonProps) {
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const confirmTimerRef = React.useRef<number | null>(null);
  const resetTimerRef = React.useRef<number | null>(null);
  const activePointerIdRef = React.useRef<number | null>(null);
  const inputModeRef = React.useRef<ConfirmationInput>("pointer");
  const isHoldingRef = React.useRef(false);
  const [inputMode, setInputMode] = React.useState<ConfirmationInput | null>(
    null
  );
  const [status, setStatus] = React.useState<HoldStatus>("idle");
  const [shouldReduceMotion, setShouldReduceMotion] = React.useState(false);

  const clearConfirmTimer = React.useCallback(() => {
    if (confirmTimerRef.current === null) return;
    window.clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = null;
  }, []);

  const completeHold = React.useCallback(() => {
    if (!isHoldingRef.current) return;

    isHoldingRef.current = false;
    activePointerIdRef.current = null;
    confirmTimerRef.current = null;
    setStatus("confirmed");
    onConfirm(inputModeRef.current);

    if (resetAfter > 0) {
      resetTimerRef.current = window.setTimeout(() => {
        setStatus("idle");
        resetTimerRef.current = null;
      }, resetAfter);
    }
  }, [onConfirm, resetAfter]);

  const cancelHold = React.useCallback(() => {
    if (!isHoldingRef.current) return;

    isHoldingRef.current = false;
    activePointerIdRef.current = null;
    clearConfirmTimer();
    setStatus("idle");
  }, [clearConfirmTimer]);

  const startHold = React.useCallback(
    (input: ConfirmationInput) => {
      if (disabled || status === "confirmed" || isHoldingRef.current) return;

      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }

      inputModeRef.current = input;
      setInputMode(input);
      isHoldingRef.current = true;
      setStatus("holding");
      confirmTimerRef.current = window.setTimeout(completeHold, duration);
    },
    [completeHold, disabled, duration, status]
  );

  React.useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setShouldReduceMotion(mediaQuery.matches);
    updatePreference();
    mediaQuery.addEventListener("change", updatePreference);
    return () => mediaQuery.removeEventListener("change", updatePreference);
  }, []);

  React.useEffect(() => {
    return () => {
      clearConfirmTimer();
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, [clearConfirmTimer]);

  React.useEffect(() => {
    if (disabled) cancelHold();
  }, [cancelHold, disabled]);

  function releasePointerCapture(pointerId: number) {
    const button = buttonRef.current;
    if (button?.hasPointerCapture(pointerId)) {
      button.releasePointerCapture(pointerId);
    }
  }

  function handlePointerDown(
    event: React.PointerEvent<HTMLButtonElement>
  ) {
    if (!event.isPrimary || event.button !== 0 || disabled) return;
    activePointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    startHold("pointer");
  }

  function handlePointerMove(
    event: React.PointerEvent<HTMLButtonElement>
  ) {
    if (
      !isHoldingRef.current ||
      activePointerIdRef.current !== event.pointerId
    ) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const boundaryPadding = 8;
    const isOutside =
      event.clientX < rect.left - boundaryPadding ||
      event.clientX > rect.right + boundaryPadding ||
      event.clientY < rect.top - boundaryPadding ||
      event.clientY > rect.bottom + boundaryPadding;

    if (isOutside) {
      cancelHold();
      releasePointerCapture(event.pointerId);
    }
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLButtonElement>) {
    if (activePointerIdRef.current !== event.pointerId) return;
    cancelHold();
    releasePointerCapture(event.pointerId);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    startHold("keyboard");
  }

  function handleKeyUp(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    cancelHold();
  }

  const isConfirmed = status === "confirmed";
  const isHolding = status === "holding";
  const overlayStyle = {
    clipPath: isHolding ? "inset(0 0 0 0)" : "inset(0 100% 0 0)",
    transitionDuration:
      shouldReduceMotion || inputMode === "keyboard"
        ? "0ms"
        : isHolding
          ? `${duration}ms`
          : "180ms",
    transitionProperty: "clip-path",
    transitionTimingFunction: isHolding
      ? "linear"
      : "cubic-bezier(0.23, 1, 0.32, 1)",
  };

  return (
    <button
      {...buttonProps}
      aria-busy={isHolding}
      className={cn(
        "relative isolate inline-flex min-h-9 min-w-40 touch-none cursor-pointer select-none items-center justify-center overflow-hidden rounded-lg border border-[#A93232]/35 bg-[#F7E4E4] px-3 py-1.5 text-sm font-medium text-[#9A2929] outline-none transition-[transform,border-color,background-color,color] duration-150 focus-visible:ring-2 focus-visible:ring-[#A93232] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        isConfirmed && "bg-[#A93232] text-white",
        className
      )}
      data-input={inputMode}
      disabled={disabled}
      onBlur={cancelHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onLostPointerCapture={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      ref={buttonRef}
      type="button"
    >
      {isConfirmed ? (
        <span className="relative flex items-center justify-center gap-1.5">
          {confirmedContent ?? (
            <>
              <Check aria-hidden="true" size={15} strokeWidth={3} />
              Confirmed
            </>
          )}
        </span>
      ) : (
        <>
          <span className="relative flex items-center justify-center gap-1.5">
            {children}
          </span>
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center gap-1.5 bg-[#A93232] px-3 text-white"
            style={overlayStyle}
          >
            {children}
          </span>
        </>
      )}
    </button>
  );
}

export type UndoNoticeProps = {
  className?: string;
  duration?: number;
  message?: string;
  onExpire: () => void;
  onUndo: (input: UndoInteraction) => void;
  undoLabel?: string;
};

export function UndoNotice({
  className,
  duration = 5000,
  message = "Action pending",
  onExpire,
  onUndo,
  undoLabel = "Undo",
}: UndoNoticeProps) {
  const onExpireRef = React.useRef(onExpire);
  const onUndoRef = React.useRef(onUndo);

  React.useEffect(() => {
    onExpireRef.current = onExpire;
    onUndoRef.current = onUndo;
  }, [onExpire, onUndo]);

  React.useEffect(() => {
    let settled = false;
    let expiryTimer: number | null = null;

    const expire = () => {
      if (settled) return;
      settled = true;
      if (expiryTimer !== null) window.clearTimeout(expiryTimer);
      onExpireRef.current();
    };

    const undo = () => {
      if (settled) return;
      settled = true;
      if (expiryTimer !== null) window.clearTimeout(expiryTimer);
      onUndoRef.current("pointer");
    };

    const toastId = dynaura.warning({
      title: message,
      duration,
      queue: true,
      className,
      secondaryButton: { title: undoLabel, onClick: undo },
      onShow: () => {
        expiryTimer = window.setTimeout(expire, duration);
      },
      onAutoClose: expire,
    });

    return () => {
      if (expiryTimer !== null) window.clearTimeout(expiryTimer);
      if (!settled) dynaura.dismiss(toastId, "api");
    };
  }, [className, duration, message, undoLabel]);

  return null;
}

export type DeferredActionButtonProps = Omit<
  HoldToConfirmButtonProps,
  "onConfirm"
> & {
  onAction: () => void | Promise<void>;
  undoDuration?: number;
  undoLabel?: string;
  undoMessage: string;
  undoClassName?: string;
};

export function DeferredActionButton({
  children,
  onAction,
  undoDuration = 5000,
  undoLabel,
  undoMessage,
  undoClassName,
  ...buttonProps
}: DeferredActionButtonProps) {
  const [isPending, setIsPending] = React.useState(false);
  const onActionRef = React.useRef(onAction);
  const pendingActionRef = React.useRef(onAction);

  React.useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  const commitAction = React.useCallback(() => {
    setIsPending(false);
    void pendingActionRef.current();
  }, []);
  const undoAction = React.useCallback(() => {
    setIsPending(false);
  }, []);
  const startUndoWindow = React.useCallback(() => {
    pendingActionRef.current = onActionRef.current;
    setIsPending(true);
  }, []);

  if (isPending) {
    return (
      <UndoNotice
        className={undoClassName}
        duration={undoDuration}
        message={undoMessage}
        onExpire={commitAction}
        onUndo={undoAction}
        undoLabel={undoLabel}
      />
    );
  }

  return (
    <HoldToConfirmButton {...buttonProps} onConfirm={startUndoWindow}>
      {children}
    </HoldToConfirmButton>
  );
}
