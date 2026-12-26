# What a company needs

There are two ways to use this. Most companies need the first one.

## 1. A company that uses eFundaHR

No code. eFundaHR is one system for many businesses, and each one sees only its own data.

1. eFundaHR staff: **Businesses**, **Add**: the name and the first administrator.
2. The administrator signs in, and fills in **Company**.
3. The administrator adds a second administrator under **Access**.
4. Then people, papers, pay and the first pay run.

Help, chat, helpdesk, reports and the activity log work from the first minute. The [training courses](/plug-and-play/help-and-training) can go into their LMS.

What must be arranged outside the app:

- an operator agreement (POPIA) between eFundaHR and the company, checked by a lawyer
- a payroll practitioner who checks the first pay run
- a test of the bank file with one small payment

A company cannot have its own logo, colors, roles, web address or data in its own Firebase project.

### Does it have an app of its own?

That app can send people to eFundaHR and ask for their status: [Connecting an app](/api/connecting-an-app).

## 2. An app that wants the same help and chat

For developers. The parts are separate, so take only what you need:

| You want | Use | Needs Firebase |
| --- | --- | --- |
| Help on the left of every page | `SidePanels` and `HelpView` from `efunda_style` | No |
| The chat | `efunda_chat` and `efunda_chat_functions` | Yes |
| Both, like here | [Help and chat in another app](/plug-and-play/help-and-chat) | Yes |
| Lessons from the help | [Help texts and training](/plug-and-play/help-and-training) | No |

Read the [limits](/plug-and-play/limits) first.
