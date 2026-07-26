import * as vscode from "vscode";
import { ApiClient } from "./apiClient";
import { SessionExplorerProvider } from "./views/sessionExplorerProvider";
import { RelevanceCodeLensProvider } from "./codeLens/relevanceCodeLensProvider";
import { LiveTelemetryStatusBar } from "./statusBar/liveTelemetryStatusBar";
import { WasteFindingNotifier } from "./notifications/wasteFindingNotifier";

import { inspectWorkspaceSessionCommand } from "./commands/inspectWorkspaceSession";
import { runOptimizationCommand } from "./commands/runOptimization";
import { configureBackendCommand } from "./commands/configureBackend";

export function activate(context: vscode.ExtensionContext) {
  // Initialize API Client with SecretStorage
  ApiClient.init(context);

  // Initialize and register Session Explorer sidebar tree
  const sessionExplorerProvider = new SessionExplorerProvider();
  const treeView = vscode.window.createTreeView("agentxray-session-explorer", {
    treeDataProvider: sessionExplorerProvider,
  });
  context.subscriptions.push(treeView);

  // Initialize and register relevance CodeLens provider
  const codeLensProvider = new RelevanceCodeLensProvider();
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { scheme: "file" }, // Target local file documents
      codeLensProvider
    )
  );

  // Initialize Status Bar and Notifier
  const statusBar = new LiveTelemetryStatusBar();
  const notifier = new WasteFindingNotifier();
  context.subscriptions.push(statusBar);
  context.subscriptions.push(notifier);

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand("agentxray.inspectWorkspaceSession", (sessionId?: string) => {
      inspectWorkspaceSessionCommand(context, sessionId);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("agentxray.runOptimization", () => {
      runOptimizationCommand(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("agentxray.configureBackend", () => {
      configureBackendCommand();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("agentxray.openSessionExplorer", () => {
      // Focuses explorer tree container
      vscode.commands.executeCommand("workbench.view.extension.agentxray-container");
    })
  );

  // Refresh CodeLens when active editor changes
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      codeLensProvider.invalidateCache();
    })
  );
}

export function deactivate() {}
