import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { perpsNetworkOptions, isSelectablePerpsChain, chainLogo } from "@/config/chains";
import { cn } from "@/lib/utils";

export function NetworkField({ selected, error, disabled, onSelect, name = "network", gridClassName }: {
  name?: string; gridClassName?: string; selected: number[]; error?: string; disabled: boolean; onSelect: (chainId: number) => void;
}) {
  const errorId = `${name}-error`;
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">Choose your network</legend>
      <div className={cn("grid grid-cols-2 gap-2.5 max-[720px]:gap-[9px] max-[370px]:grid-cols-1", gridClassName)}>
        {perpsNetworkOptions.map((chain) => {
          const available = isSelectablePerpsChain(chain.id);
          const inputId = `${name}-${chain.id}`;
          const checked = selected.length === 1 && selected[0] === chain.id;
          return (
            <Label
              htmlFor={inputId}
              className={cn(
                "relative flex min-h-[72px] items-center gap-[11px] rounded-[20px] border border-(--panel-border) bg-(--surface) px-[15px] py-3.5 transition-[background,border-color] duration-150 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-(--focus-ring) max-[720px]:min-h-[63px] max-[720px]:gap-2 max-[720px]:rounded-[15px] max-[720px]:px-2.5 max-[720px]:py-3 max-[370px]:gap-3 max-[370px]:px-[9px]",
                available && !disabled && "cursor-pointer hover:bg-(--control-hover)",
                checked && available && "border-(--selected-border) bg-(--selected-bg) hover:bg-(--selected-bg)",
                available && error && "border-(--status-danger)",
                !available && "cursor-not-allowed opacity-65",
              )}
              key={chain.id}
            >
              <img className="size-[34px] shrink-0 rounded-full bg-(--soft) object-contain p-1 max-[720px]:size-[27px] max-[370px]:size-8" src={chainLogo(chain.id)} width={36} height={36} alt="" />
              <span className="min-w-0">
                <strong className="block text-[14px] leading-[1.4] font-medium max-[720px]:text-[13px] max-[720px]:leading-[1.45] max-[370px]:text-[14px]">{chain.name}</strong>
                {!available && <span className="block text-[13px] font-normal leading-snug">Coming soon</span>}
              </span>
              <input type="radio"
                id={inputId}
                name={name}
                value={String(chain.id)}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                className="sr-only"
                checked={checked}
                disabled={disabled || !available}
                onChange={() => onSelect(chain.id)}
                onClick={() => { if (checked) onSelect(chain.id); }}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter") {
                    event.preventDefault();
                    onSelect(chain.id);
                  }
                }}
              />
            </Label>
          );
        })}
      </div>
      <FieldError id={errorId} message={error} />
    </fieldset>
  );
}
