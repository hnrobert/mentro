import { AddFtsFilename1766000002000 } from "./1766000002000-AddFtsFilename";
import { FtsContentful1766000001000 } from "./1766000001000-FtsContentful";
import { IndexLog1766000003000 } from "./1766000003000-IndexLog";
import { IntelligenceLayer1788113759723 } from "./1788113759723-IntelligenceLayer";
import { KnowledgeBase1787780185568 } from "./1787780185568-KnowledgeBase";
import { Acl1789628690218 } from "./1789628690218-Acl";
import { HiddenSlides1790664873335 } from "./1790664873335-HiddenSlides";
import { Translation1794765149835 } from "./1794765149835-Translation";
import { ModelRegistry1794935578174 } from "./1794935578174-ModelRegistry";
import { DirGroups1795009964258 } from "./1795009964258-DirGroups";
import { EmailVerification1795024643970 } from "./1795024643970-EmailVerification";
import { AccountPreferences1795585841543 } from "./1795585841543-AccountPreferences";
import { SessionLineage1795716883368 } from "./1795716883368-SessionLineage";
import { SearchHistory1796143125324 } from "./1796143125324-SearchHistory";
import { Init1766000000000 } from "./1766000000000-Init";

// The DataSource option is cast at the consumption site (see data-source):
// typeorm@1 expects `(string | Function)[]`, which migration classes
// satisfy at runtime but not structurally.
export const migrations = [
  Init1766000000000,
  FtsContentful1766000001000,
  AddFtsFilename1766000002000,
  IndexLog1766000003000,
  KnowledgeBase1787780185568,
  IntelligenceLayer1788113759723,
  Acl1789628690218,
  HiddenSlides1790664873335,
  Translation1794765149835,
  ModelRegistry1794935578174,
  DirGroups1795009964258,
  EmailVerification1795024643970,
  AccountPreferences1795585841543,
  SessionLineage1795716883368,
  SearchHistory1796143125324,
];
