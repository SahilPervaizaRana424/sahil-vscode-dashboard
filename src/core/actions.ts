export interface CustomAction {
    label: string;
    command: string;
}

const MAX_ACTIONS = 6;

export function parseActions(value: unknown): CustomAction[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value
        .filter(
            (item): item is CustomAction =>
                typeof item?.label === "string" && item.label.trim() !== "" &&
                typeof item?.command === "string" && item.command.trim() !== "",
        )
        .slice(0, MAX_ACTIONS)
        .map(({ label, command }) => ({ label: label.trim(), command: command.trim() }));
}
