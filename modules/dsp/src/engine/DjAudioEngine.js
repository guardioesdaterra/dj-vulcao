// DjAudioEngine.js - two decks, two channel strips, crossfader, one echo FX
// sends, master bus. Context-agnostic: pass a real AudioContext in the app or
// an OfflineAudioContext in tests. No DOM anywhere.

import { Deck } from './Deck.js';
import { MixerChannel } from './MixerChannel.js';
import { Crossfader } from './Crossfader.js';
import { MasterBus } from './MasterBus.js';
import { EchoEffect } from './effects/EchoEffect.js';

export class DjAudioEngine {
  constructor(context) {
    this.context = context;
    this._decodeJobs = new WeakMap();

    this.deckA = new Deck(context, { name: 'A' });
    this.deckB = new Deck(context, { name: 'B' });

    this.chA = new MixerChannel(context, { name: 'A' });
    this.chB = new MixerChannel(context, { name: 'B' });

    this.crossfader = new Crossfader(context);
    this.echoA = new EchoEffect(context);
    this.echoB = new EchoEffect(context);
    this.master = new MasterBus(context);

    // Deck -> channel strip.
    this.deckA.output.connect(this.chA.input);
    this.deckB.output.connect(this.chB.input);

    // Channels -> crossfader buses.
    this.chA.out.connect(this.crossfader.busA);
    this.chB.out.connect(this.crossfader.busB);

    // Wet-only post-fader sends. Each return goes to its own crossfader leg,
    // so moving away from a deck silences both its dry signal and echo tail.
    this.chA.fxSend.connect(this.echoA.input);
    this.chB.fxSend.connect(this.echoB.input);
    this.echoA.out.connect(this.crossfader.busA);
    this.echoB.out.connect(this.crossfader.busB);

    // Crossfader -> master -> destination.
    this.crossfader.out.connect(this.master.input);
    this.master.connect(context.destination);
  }

  // Browser entry point: decode a File/ArrayBuffer into a deck.
  async loadArrayBuffer(deck, arrayBuffer) {
    if (deck !== this.deckA && deck !== this.deckB) throw new TypeError('Unknown deck');
    const token = {};
    this._decodeJobs.set(deck, token);
    const audio = await this.context.decodeAudioData(arrayBuffer);
    if (this._decodeJobs.get(deck) !== token) return null;
    deck.loadBuffer(audio);
    return audio;
  }
}
