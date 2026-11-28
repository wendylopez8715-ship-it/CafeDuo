import { EventEmitter } from "node:events";

export default class EventManager extends EventEmitter {
  constructor() {
    super();
  }
}