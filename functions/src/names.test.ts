import { describe, expect, it } from 'vitest';
import { firstName, personName, withPersonNames } from '@aditum-chat/shared';

describe('personName', () => {
  it.each([
    ['DIEGO SOPORTE ADITUM', 'Diego Soporte Aditum'],
    ['diego rojas', 'Diego Rojas'],
    ['  ÁNGELA   MUÑOZ ', 'Ángela Muñoz'],
    ['MARÍA DE LOS ÁNGELES', 'María de los Ángeles'],
    ['DE LA O PÉREZ', 'De la O Pérez'],
    ["ANA-LUCÍA O'NEILL", "Ana-Lucía O'Neill"],
    ['Juan RODRÍGUEZ', 'Juan Rodríguez'],
    ['Fiona McKenzie', 'Fiona McKenzie'],
    ['Laura de Aditum', 'Laura de Aditum'],
    ['agente@aditumcr.com', 'agente@aditumcr.com'],
    ['', ''],
  ])('%j → %j', (name, expected) => expect(personName(name)).toBe(expected));

  it('greets by first name', () => {
    expect(firstName('LUIS FERNANDO SALAS')).toBe('Luis');
    expect(firstName(undefined)).toBe('');
  });
});

describe('withPersonNames', () => {
  it('fixes people and leaves companies, texts, the bot and other objects alone', () => {
    const at = new Date();
    const conv = {
      contactNombre: 'DIEGO ROJAS',
      asignadoNombre: null,
      clientNombre: 'ADITUM CR',
      participantesInfo: { a: { nombre: 'ANA MORA', tipo: 'user' } },
      lastMessage: { texto: 'HOLA', senderNombre: 'DIEGO ROJAS', senderTipo: 'user', at },
    };
    expect(withPersonNames(conv)).toEqual({
      contactNombre: 'Diego Rojas',
      asignadoNombre: null,
      clientNombre: 'ADITUM CR',
      participantesInfo: { a: { nombre: 'Ana Mora', tipo: 'user' } },
      lastMessage: { texto: 'HOLA', senderNombre: 'Diego Rojas', senderTipo: 'user', at },
    });
    expect(withPersonNames(conv).lastMessage.at).toBe(at);
    expect(withPersonNames({ sender: { tipo: 'bot', id: 'bot', nombre: 'ADEN' } }).sender.nombre).toBe('ADEN');
  });

  it('only takes `nombre` as a person in people collections', () => {
    expect(withPersonNames({ nombre: 'ANA MORA' }, 'contacts/x').nombre).toBe('Ana Mora');
    expect(withPersonNames({ nombre: 'ADITUM CR' }, 'clients/x').nombre).toBe('ADITUM CR');
  });
});
