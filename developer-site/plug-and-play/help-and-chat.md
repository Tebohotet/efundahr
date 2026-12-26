# Help and chat in another app

For a Flutter app with Firebase. Look in `app/lib/features/chat/chat_setup.dart` for a working example of everything on this page.

## 1. Add the packages

```yaml
dependencies:
  efunda_style:
    path: ../packages/efunda_style   # copy the folder, see Limits
  efunda_chat:
    git:
      url: https://github.com/TebohoTet/efunda_chat.git
      ref: v1.3.0
```

Always use a tag, never `main`. If the app also uses `efunda_docs`, its `ref` must be `v1.0.0`, the one that the chat asks for.

## 2. Help

Write the help in one JSON file: [Help texts and training](/plug-and-play/help-and-training). Then, once in `main()`:

```dart
SidePanels.setup = SidePanelsSetup(
  help: (context, key) {
    final topic = HelpBook.of(key);           // your own list of HelpTopic
    return topic == null ? null : HelpView(topic, onOpenLink: openDocs);
  },
);
```

Without a setup nothing is shown, so an app can take the package first and add help later.

## 3. Put it on every page

| Your page uses | Do |
| --- | --- |
| `AppFrame` | `FrameTab(help: 'orders', ...)` |
| `AdminSectionHost` | `AdminSectionHost(help: 'order', ...)` |
| A frame of its own | Put the body, below the header, in `SidePanels(help: 'order', child: ...)` |

| Setting of `SidePanels` | For |
| --- | --- |
| `chat: false` | The pages of the chat itself, and the sign-in page |
| `top` | A page that has its header inside `child`: the height of that header |

From 1100 pixels wide there are tabs at the sides. Below that there is a bar at the bottom.

## 4. The chat in the app

```dart
EfundaChat.init(config);                      // after Firebase.initializeApp
SidePanels.setup = SidePanelsSetup(
  help: ...,
  chat: (context, {required inSheet}) => ChatPanel(inSheet: inSheet),
  chatReady: () => EfundaChat.service.uid != null,
  unread: () => EfundaChat.service.unreadTotal(),
);
```

- Copy `chat_panel.dart` and change `newMessage`: your app decides which people somebody can choose from.
- Give the `MaterialApp` the addresses of the chat: `onGenerateRoute: HrChat.route`. With go_router, see the README of `efunda_chat`.
- Write your own `consentText`. Say honestly what is kept: the internet address and device are sealed with every message, also with `LocationRule.off`.

## 5. The chat on the server

1. `functions/package.json`: `"efunda_chat_functions": "github:TebohoTet/efunda_chat_functions#v1.0.0"`
2. Write your rules, with `functions/src/chat/chat.ts` as the example. `canTalk` is the most important one: it decides who can write to whom.
3. Export the functions, as at the end of `functions/src/index.ts`.
4. Copy the two rules snippets and the two index files from the `rules` folder of that package. Add `resource == null` to the Storage rule.
5. Make the key once for each Firebase project:

```bash
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))" | firebase functions:secrets:set CHAT_LOCATION_KEY --data-file=- --project your-project
```

## 6. Check it

- [ ] Somebody from company A cannot find or write to somebody from company B
- [ ] A person who lost access cannot send any more
- [ ] A reported message reaches the right people, and not the person it is about
- [ ] Somebody who is not in a chat cannot read it (rules test)
- [ ] The notice says what is really stored, and a lawyer has read it
- [ ] Every page has help, on a phone too

`functions/src/chat/chat.test.ts` and `firestore-tests/` have these tests for eFundaHR. Copy them first, then change them.
