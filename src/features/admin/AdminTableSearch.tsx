import { useState, type Ref } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AdminTableSearch({ placeholder, label, initialValue = "", inputRef, onSearch }: {
  placeholder: string; label: string; initialValue?: string; inputRef?: Ref<HTMLInputElement>; onSearch: (value: string) => void;
}) {
  const [input, setInput] = useState(initialValue);
  return <form role="search" aria-label={label} className="flex min-w-0 items-center gap-1 max-sm:order-last max-sm:w-full"
    onSubmit={event => { event.preventDefault(); onSearch(input.trim()); }}>
    <Input ref={inputRef} type="search" aria-label={`${label} by ${placeholder.toLowerCase()}`} placeholder={placeholder}
      maxLength={160} value={input} className="min-h-11 min-w-0 text-sm sm:w-52 lg:w-64"
      onChange={event => { setInput(event.target.value); if (!event.target.value) onSearch(""); }} />
    <Button size="icon-sm" variant="ghost" type="submit" aria-label={label} className="size-11"><Search size={17} aria-hidden="true" /></Button>
  </form>;
}
