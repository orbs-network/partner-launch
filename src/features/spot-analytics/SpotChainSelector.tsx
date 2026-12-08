import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Layers, Search } from "lucide-react";
import { Popover } from "radix-ui";
import { spotSupportedChains } from "@/config/spot-chains";

type Chain = { id: number; name: string; logo?: string };
const all = { id: 0, name: "All chains" };
const allChainLogos = [1, 137, 42161, 56].map(id => spotSupportedChains.find(chain => chain.id === id)!.logo);

function ChainIcon({ chain }: { chain: Chain }) {
  if (chain.id === all.id) return <span aria-hidden="true" className="grid size-6 shrink-0 grid-cols-2 grid-rows-2 gap-0.5">
    {allChainLogos.map(logo => <img key={logo} src={logo} alt="" className="size-full rounded-[3px] object-contain" />)}
  </span>;
  if (!chain.logo) return <Layers size={20} aria-hidden="true" />;
  return <img src={chain.logo} alt="" className="size-6 shrink-0 rounded-md object-contain" />;
}

export function SpotChainSelector({ chains, selected, onSelect }: { chains: Chain[]; selected?: number; onSelect: (id?: number) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const current = chains.find(chain => chain.id === selected) ?? all;
  const query = search.trim().toLowerCase();
  const options = [all, ...chains].filter(chain => chain.name.toLowerCase().includes(query) || String(chain.id) === query);
  const active = options.find(chain => chain.id === activeId) ?? options[0];
  function choose(chain: Chain) {
    onSelect(chain.id || undefined);
    setOpen(false);
  }
  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (!active || event.nativeEvent.isComposing) return;
    if (event.key === "Enter") { event.preventDefault(); choose(active); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = options.indexOf(active);
    const next = options[(index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length];
    setActiveId(next.id);
    document.getElementById(`${listId}-${next.id}`)?.scrollIntoView({ block: "nearest" });
  }
  return <Popover.Root open={open} onOpenChange={value => { setOpen(value); if (value) { setSearch(""); setActiveId(current.id); } }}>
    <Popover.Trigger disabled={!chains.length} aria-label={`Filter Spot analytics by chain, ${current.name}`}
      className="flex min-h-11 appearance-none items-center gap-2 rounded-xl border border-solid border-(--edge) bg-(--surface) px-3 text-[13px] font-medium text-(--secondary-text) hover:bg-(--soft) data-[state=open]:bg-(--soft) disabled:opacity-50">
      <ChainIcon chain={current} />{current.name}<ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180 text-(--muted)" : "text-(--muted)"} />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content align="end" sideOffset={6} collisionPadding={12} aria-label="Choose a chain"
        onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}
        className="z-50 flex max-h-(--radix-popover-content-available-height) w-72 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-(--edge) bg-(--surface) text-(--text) shadow-[0_12px_32px_var(--dialog-shadow)]">
        <label className="flex min-h-12 shrink-0 items-center gap-2.5 border-b border-(--edge) px-4 text-(--muted) focus-within:text-(--text)">
          <Search size={17} aria-hidden="true" className="shrink-0 opacity-60" />
          <input ref={input} role="combobox" aria-label="Search networks" aria-expanded={open} aria-controls={listId}
            aria-autocomplete="list" aria-activedescendant={active && `${listId}-${active.id}`} autoComplete="off" spellCheck={false}
            placeholder="Search networks" value={search} onChange={e => { setSearch(e.target.value); setActiveId(0); }}
            onKeyDown={navigate} className="min-w-0 flex-1 appearance-none rounded-none border-0 bg-transparent py-2 text-base text-(--text) outline-none placeholder:text-(--muted) focus-visible:outline-none sm:text-sm" />
        </label>
        <div id={listId} role="listbox" aria-label="Chains" className="max-h-[17.25rem] min-h-0 overflow-y-auto overscroll-contain p-1.5">
          {options.map(chain => <div key={chain.id} id={`${listId}-${chain.id}`} role="option" aria-selected={current.id === chain.id}
              onPointerMove={() => setActiveId(chain.id)} onMouseDown={e => e.preventDefault()} onClick={() => choose(chain)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-sm ${active?.id === chain.id ? "bg-(--soft)" : ""}`}>
              <ChainIcon chain={chain} />{chain.name}
              {current.id === chain.id && <Check size={16} strokeWidth={2} className="ms-auto text-(--secondary-text)" aria-hidden="true" />}
            </div>)}
        </div>
        {!options.length && <p role="status" className="px-4 pb-4 text-sm text-(--muted)">No matching networks</p>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
