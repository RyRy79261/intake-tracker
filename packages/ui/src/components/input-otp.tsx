"use client"

import * as React from "react"
import { OTPInput, OTPInputContext } from "input-otp"

import { cn } from "../lib/utils"

const InputOTP = React.forwardRef<
  React.ElementRef<typeof OTPInput>,
  React.ComponentPropsWithoutRef<typeof OTPInput>
>(({ className, containerClassName, ...props }, ref) => (
  <OTPInput
    ref={ref}
    containerClassName={cn("flex w-fit items-center gap-2 has-[:disabled]:opacity-50", containerClassName)}
    className={cn("disabled:cursor-not-allowed", className)}
    {...props}
  />
))
InputOTP.displayName = "InputOTP"

const InputOTPGroup = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn("flex items-center", className)} {...props} />,
)
InputOTPGroup.displayName = "InputOTPGroup"

const InputOTPSlot = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div"> & { index: number }>(
  ({ index, className, ...props }, ref) => {
    const { slots } = React.useContext(OTPInputContext)
    const slot = slots[index]
    return (
      <div
        ref={ref}
        className={cn(
          "relative flex h-11 w-8 items-center justify-center border-y border-r border-input bg-[var(--field-bg,hsl(var(--background)))] font-mono text-lg first:border-l",
          slot?.isActive && "z-10 outline outline-2 outline-ring",
          className,
        )}
        {...props}
      >
        {slot?.char}
        {slot?.hasFakeCaret && <div className="pointer-events-none absolute h-5 w-px animate-pulse bg-foreground" />}
      </div>
    )
  },
)
InputOTPSlot.displayName = "InputOTPSlot"

const InputOTPSeparator = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => <div ref={ref} aria-hidden="true" className={cn("h-0.5 w-3 bg-muted-foreground", className)} {...props} />,
)
InputOTPSeparator.displayName = "InputOTPSeparator"

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator }
