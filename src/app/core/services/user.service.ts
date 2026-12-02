import { Injectable } from "@angular/core";
import { environment } from "../../../environments/environment";
import { decrypt } from "../../shared/utils/util-encrypt";

const path = environment.TERCEROS_SERVICE;

@Injectable({
  providedIn: "root",
})
export class UserService {
  constructor() {}

  public getPersonaId(): Promise<number> {
    return new Promise((resolve, reject) => {
      const strcryptedId = localStorage.getItem("persona_id");
      if (!strcryptedId) {
        reject(new Error("No id found"));
        return;
      }
      let strId: unknown;
      try {
        strId = decrypt(strcryptedId);
      } catch {
        reject(new Error("No id found"));
        return;
      }
      const id = Number.parseInt(String(strId), 10);
      if (Number.isSafeInteger(id) && id > 0) {
        resolve(id);
      } else {
        reject(new Error("No id found"));
      }
    });
  }
}
