import tseslint from "typescript-eslint";

// Readers get their facts from the file. The time of day, chance and the network have no place in here: a doctor must
// see the same recording twice, and it must not leave the machine.
const banned = (selector, message) => ({ selector, message: `@intake/recordings: ${message}` });

export default [
  {
    files: ["src/**/*.ts", "test/**/*.ts"],
    languageOptions: { parser: tseslint.parser },
    rules: { "no-unused-vars": "off", "no-undef": "off", "prefer-const": "error", eqeqeq: "error" },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        banned("CallExpression[callee.object.name='Date'][callee.property.name='now']", "do not read the time of day."),
        banned("NewExpression[callee.name='Date'][arguments.length=0]", "do not read the time of day."),
        banned("CallExpression[callee.object.name='Math'][callee.property.name='random']", "no chance."),
        banned("CallExpression[callee.name='fetch']", "recordings never leave the machine."),
        banned("NewExpression[callee.name='XMLHttpRequest']", "recordings never leave the machine."),
        banned("NewExpression[callee.name='WebSocket']", "recordings never leave the machine."),
      ],
    },
  },
];
