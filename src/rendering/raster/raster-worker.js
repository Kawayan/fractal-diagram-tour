import { createTaskRunner } from './task-runner.js';

const receive = createTaskRunner((message, transfer = []) => self.postMessage(message, transfer));
self.onmessage = ({ data }) => receive(data);
self.postMessage({ ready: true });
