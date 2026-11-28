"use client";

import { useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";

export type ConfirmDialogOptions = {
  title?: string;
  confirmText?: string;
  cancelText?: string;
};

type ConfirmDialogState =
  | { open: false }
  | {
      open: true;
      message: string;
      title: string;
      confirmText: string;
      cancelText: string;
      resolve: (confirmed: boolean) => void;
    };

type Listener = () => void;

const CLOSED_STATE: ConfirmDialogState = { open: false };
let currentState: ConfirmDialogState = CLOSED_STATE;
const listeners = new Set<Listener>();

function emit(next: ConfirmDialogState): void {
  currentState = next;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ConfirmDialogState {
  return currentState;
}

function getServerSnapshot(): ConfirmDialogState {
  return CLOSED_STATE;
}

export function confirmDialog(
  message: string,
  options: ConfirmDialogOptions = {},
): Promise<boolean> {
  if (currentState.open) {
    currentState.resolve(false);
  }
  return new Promise((resolve) => {
    emit({
      open: true,
      message,
      title: options.title || "确认",
      confirmText: options.confirmText || "确认",
      cancelText: options.cancelText || "取消",
      resolve,
    });
  });
}

function settleConfirmDialog(confirmed: boolean): void {
  if (!currentState.open) return;
  const { resolve } = currentState;
  emit({ open: false });
  resolve(confirmed);
}

export function AdminConfirmDialogHost() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <AlertDialog
      open={state.open}
      onOpenChange={(open) => {
        if (!open) settleConfirmDialog(false);
      }}
    >
      <AlertDialogPopup id="admin-confirm-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{state.open ? state.title : "确认"}</AlertDialogTitle>
          <AlertDialogDescription id="admin-dialog-message" className="whitespace-pre-line">
            {state.open ? state.message : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose
            id="admin-dialog-cancel"
            render={<Button type="button" variant="outline" />}
            onClick={() => settleConfirmDialog(false)}
          >
            {state.open ? state.cancelText : "取消"}
          </AlertDialogClose>
          <Button id="admin-dialog-confirm" type="button" onClick={() => settleConfirmDialog(true)}>
            {state.open ? state.confirmText : "确认"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
