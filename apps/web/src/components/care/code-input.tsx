"use client";

import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@intake/ui/input-otp";
import { CODE_DIGITS } from "@/lib/care/contract";

const HALF = CODE_DIGITS / 2;
const digits = (text: string) => text.replace(/\D/g, "");

interface Props {
  id: string;
  /** Digits only: the dash is drawn. */
  value: string;
  onChange: (digits: string) => void;
  required?: boolean;
  "data-field"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string | undefined;
}

/** The code in two groups of four, as it is written everywhere else. One pasted with its dash fits. */
export function CodeInput(props: Props) {
  return (
    <InputOTP {...props} maxLength={CODE_DIGITS} minLength={CODE_DIGITS} pattern="^\d+$" inputMode="numeric" autoComplete="off" pasteTransformer={digits}>
      {[0, HALF].map((first) => (
        <InputOTPGroup key={first}>
          {Array.from({ length: HALF }, (_, i) => (
            <InputOTPSlot key={i} index={first + i} />
          ))}
        </InputOTPGroup>
      )).flatMap((group, i) => (i ? [<InputOTPSeparator key="dash" />, group] : [group]))}
    </InputOTP>
  );
}
