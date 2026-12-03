import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useStepBusy } from "../hooks/useStepBusy";
import { LoaderCircle, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface Props<T> {
  label: string;
  description?: string;
  saveLabel?: string;
  hideDisabledTrigger?: boolean;
  value: T;
  validate: (value: T) => string | undefined;
  onSave: (value: T) => void;
  checkBeforeSave?: (value: T, signal: AbortSignal) => Promise<string | undefined>;
  onBusyChange?: (busy: boolean) => void;
  disabled: boolean;
  children: (value: T, change: (value: T) => void, error: string | undefined) => ReactNode;
}

export function ReviewFieldDialog<T>({ label, description, saveLabel = "Save changes", hideDisabledTrigger = false, value, validate, onSave, checkBeforeSave, onBusyChange, disabled, children }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [edited, setEdited] = useState(value);
  const [attempted, setAttempted] = useState(false);
  const [issue, setIssue] = useState<string>();
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);
  const locked = disabled || checking;
  useStepBusy(checking, onBusyChange);
  useEffect(() => () => request.current?.abort(), []);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (issue && !checking) form.current?.querySelector("input")?.focus();
  }, [issue, checking]);
  function changeValue(next: T) {
    setEdited(next);
    setIssue(undefined);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (locked || request.current) return;
    setAttempted(true);
    if (validate(edited)) {
      form.current?.querySelector("input")?.focus();
      return;
    }
    if (checkBeforeSave) {
      const attempt = new AbortController();
      request.current = attempt;
      setChecking(true);
      setIssue(undefined);
      try {
        const problem = await checkBeforeSave(edited, attempt.signal);
        if (attempt.signal.aborted) return;
        if (problem) {
          setIssue(problem);
          return;
        }
      } catch {
        if (!attempt.signal.aborted) {
          setIssue("Couldn’t check availability. Try saving again.");
        }
        return;
      } finally {
        request.current = null;
        if (!attempt.signal.aborted) setChecking(false);
      }
    }
    setOpen(false);
    onSave(edited);
  }
  function changeOpen(next: boolean) {
    if (locked || request.current) return;
    if (next) {
      changeValue(value);
      setAttempted(false);
    }
    setOpen(next);
  }
  return <Dialog open={open} onOpenChange={changeOpen} dismissible={!locked}>
    {(!hideDisabledTrigger || !disabled) && <DialogTrigger asChild>
      <Button variant="ghost" size="icon" type="button" disabled={disabled} aria-label={`Edit ${label}`} title={`Edit ${label}`} data-focus-style="background"
        className="size-11 rounded-lg text-(--link) focus-visible:bg-(--primary-soft) focus-visible:outline-none max-[720px]:size-11 forced-colors:focus-visible:forced-color-adjust-none forced-colors:focus-visible:bg-[Highlight] forced-colors:focus-visible:text-[HighlightText]">
        <Pencil size={16} aria-hidden="true" />
      </Button>
    </DialogTrigger>}
    <DialogContent showCloseButton={!locked} className="max-h-[85dvh] overflow-y-auto md:w-[640px]" onOpenAutoFocus={event => {
      const input = form.current?.querySelector<HTMLInputElement>("input:checked, input:not([type=radio])") ?? form.current?.querySelector("input");
      if (input) { event.preventDefault(); input.focus({ preventScroll: true }); }
    }}>
      <DialogTitle>Edit {label}</DialogTitle>
      <DialogDescription className={description ? undefined : "sr-only"}>{description ?? "Save your changes to return to the setup review."}</DialogDescription>
      <form ref={form} noValidate className="mt-5" onSubmit={submit}>
        <fieldset disabled={checking} className="m-0 min-w-0 border-0 p-0">
          {children(edited, changeValue, (attempted ? validate(edited) : undefined) ?? issue)}
        </fieldset>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild><Button type="button" variant="ghost" disabled={locked}>Cancel</Button></DialogClose>
          <Button type="submit" disabled={locked} aria-busy={checking}>
            {saveLabel}
            {checking && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
