import type { EventType } from "../api/types";

interface EventTypeFilterChipsProps {
  selectedTypes: EventType[];
  onChange: (types: EventType[]) => void;
}

const KNOWN_EVENT_TYPES: { type: EventType; label: string; colorClass: string; activeColorClass: string }[] = [
  {
    type: "PromptStarted",
    label: "Prompt Started",
    colorClass: "border-primary/20 text-primary/70 hover:bg-primary/5 hover:text-primary",
    activeColorClass: "bg-primary/20 border-primary text-primary font-bold shadow-sm shadow-primary/10",
  },
  {
    type: "PromptFinished",
    label: "Prompt Finished",
    colorClass: "border-muted/30 text-muted hover:bg-card-hover hover:text-foreground",
    activeColorClass: "bg-muted-darker/20 border-muted text-foreground font-bold",
  },
  {
    type: "ToolStarted",
    label: "Tool Started",
    colorClass: "border-warning/20 text-warning/70 hover:bg-warning/5 hover:text-warning",
    activeColorClass: "bg-warning/20 border-warning text-warning font-bold shadow-sm shadow-warning/10",
  },
  {
    type: "ToolFinished",
    label: "Tool Finished",
    colorClass: "border-muted/30 text-muted hover:bg-card-hover hover:text-foreground",
    activeColorClass: "bg-muted-darker/20 border-muted text-foreground font-bold",
  },
  {
    type: "FileRead",
    label: "File Read",
    colorClass: "border-success/20 text-success/70 hover:bg-success/5 hover:text-success",
    activeColorClass: "bg-success/20 border-success text-success font-bold shadow-sm shadow-success/10",
  },
  {
    type: "ResponseFinished",
    label: "Response Finished",
    colorClass: "border-primary/20 text-primary/70 hover:bg-primary/5 hover:text-primary",
    activeColorClass: "bg-primary/20 border-primary text-primary font-bold shadow-sm shadow-primary/10",
  },
];

export default function EventTypeFilterChips({ selectedTypes, onChange }: EventTypeFilterChipsProps) {
  const toggleType = (type: EventType) => {
    if (selectedTypes.includes(type)) {
      // If last one, we might keep it or allow clearing all. Let's allow clearing all (which means no filter).
      onChange(selectedTypes.filter((t) => t !== type));
    } else {
      onChange([...selectedTypes, type]);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 select-none font-mono text-[10px]">
      <span className="text-muted mr-1 uppercase font-semibold tracking-wider">Filter Events:</span>
      {KNOWN_EVENT_TYPES.map(({ type, label, colorClass, activeColorClass }) => {
        const isActive = selectedTypes.includes(type);
        return (
          <button
            key={type}
            onClick={() => toggleType(type)}
            className={`px-2.5 py-1 rounded-full border transition-all duration-200 cursor-pointer ${
              isActive ? activeColorClass : colorClass
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
