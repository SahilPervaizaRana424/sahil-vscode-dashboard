import * as vscode from "vscode";
import { SahilHomeProvider } from "./dashboardProvider";

export function activate(context: vscode.ExtensionContext): void {
    const provider = new SahilHomeProvider(context);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(
            "sahilDashboardView",
            provider,
        ),
    );

    const command = vscode.commands.registerCommand(
        "sahilDashboard.open",
        () => vscode.commands.executeCommand(
            "workbench.view.extension.sahilHome",
        ),
    );

    context.subscriptions.push(command);
}

export function deactivate(): void {}
