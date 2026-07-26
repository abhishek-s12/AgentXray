interface VSCodeApi {
  postMessage(message: any): void;
  getState(): any;
  setState(state: any): void;
}

declare function acquireVsCodeApi(): VSCodeApi;

class VSCodeWrapper {
  private readonly vscodeApi: VSCodeApi | undefined;

  constructor() {
    if (typeof acquireVsCodeApi !== "undefined") {
      this.vscodeApi = acquireVsCodeApi();
    }
  }

  public postMessage(message: any) {
    if (this.vscodeApi) {
      this.vscodeApi.postMessage(message);
    } else {
      console.log("Mock postMessage:", message);
    }
  }

  public getState(): any {
    return this.vscodeApi ? this.vscodeApi.getState() : undefined;
  }

  public setState(state: any): void {
    if (this.vscodeApi) {
      this.vscodeApi.setState(state);
    }
  }
}

export const vscode = new VSCodeWrapper();
