import * as vscode from "vscode";
import { ApiClient } from "../apiClient";

export async function configureBackendCommand() {
  const currentUrl = vscode.workspace.getConfiguration("agentxray").get<string>("apiBaseUrl") || "http://localhost:8000";
  
  const baseUrl = await vscode.window.showInputBox({
    prompt: "Enter AgentXray Backend API Base URL",
    value: currentUrl,
    validateInput: (val) => {
      try {
        new URL(val);
        return null;
      } catch {
        return "Please enter a valid URL.";
      }
    }
  });

  if (!baseUrl) return;

  const currentToken = await ApiClient.getIngestToken();
  const token = await vscode.window.showInputBox({
    prompt: "Enter Ingest Token (stored securely in SecretStorage)",
    value: currentToken === "local-dev-token" ? "" : currentToken,
    password: true,
    placeHolder: "Enter token or leave empty for local development",
  });

  if (token === undefined) return;

  // Save base URL in workspace configuration
  await vscode.workspace.getConfiguration("agentxray").update("apiBaseUrl", baseUrl, vscode.ConfigurationTarget.Global);
  
  // Save token in SecretStorage
  await ApiClient.setIngestToken(token || "local-dev-token");

  vscode.window.showInformationMessage("AgentXray: Backend connection configured successfully.");
}
