// Runs one calculation away from the server's own thread, so that a long one
// holds nothing else up and can be stopped.
import { parentPort, workerData } from "node:worker_threads";
import { createEngine } from "./sources.js";
import { answerQuestion } from "./answer.js";

parentPort.postMessage(answerQuestion(createEngine(), workerData));
