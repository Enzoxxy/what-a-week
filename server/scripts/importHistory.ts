import { importHistoryPlan } from "../repository";

const result = importHistoryPlan("replace");
console.log(`Imported ${result.importedWeeks} week(s).`);
