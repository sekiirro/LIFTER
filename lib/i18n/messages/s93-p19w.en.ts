/* S93 P19W WO Reports and Add client. English copy for the rebuilt pages. */
export const s93P19wEn = {
  's93.rep.subtitle':
    'Collections, commissions and installments for one month, and platform totals for the owner.',
  's93.rep.showMore': 'Show more',
  's93.rep.allShown': 'All rows shown',
  's93.rep.noData': 'No data for this range',
  's93.rep.cat.platform': 'Platform',
  's93.rep.cat.payments': 'Payments',
  's93.rep.cat.data': 'Data',
  's93.rep.back': 'Back to all workspaces',
  's93.rep.monthNav': 'Month',
  's93.rep.rows': '{count} rows',
  's93.rep.pendingRates': '{count} pending rates',
  's93.rep.filters': 'Report filters',
  's93.rep.exportHint':
    'Exports every client in the chosen scope as one CSV file. Large files take a moment to prepare.',
  's93.rep.exportStatus': 'Export status',
  's93.add.subtitle':
    'Create a client account yourself. It stays pending until you review and approve it.',
  's93.add.step.package': 'Package',
  's93.add.step.client': 'Client',
  's93.add.step.payments': 'Payments',
  's93.add.steps': 'Add client steps',
  's93.add.stepOf': 'Step {n} of {total}',
  's93.add.continue': 'Continue',
  's93.add.back': 'Go back',
  's93.add.packageHint':
    'The package decides the price and the length of the subscription.',
  's93.add.sectionAccount': 'Account',
  's93.add.sectionAccountHint': 'How the client signs in.',
  's93.add.sectionContact': 'Contact',
  's93.add.sectionContactHint':
    'We use the email and phone number to reach the client.',
  's93.add.passwordHint':
    'The client can change this password after the first sign-in.',
  's93.add.usernameHint':
    '3 to 20 characters. English letters, digits, dots and underscores.',
  's93.add.telegramHint': 'Starts with @ or just the name.',
  's93.add.selectPackage': 'Choose a package',
  's93.add.selectCountry': 'Country',
  's93.add.searchCountry': 'Search countries',
  's93.add.noCountry': 'No countries found.',
  's93.add.clearSearch': 'Clear search',
  's93.add.required': 'This field is required.',
  's93.add.errEmail': 'Enter a valid email address.',
  's93.add.errName':
    'Enter at least three names, for example first, middle and last.',
  's93.add.errUsername':
    'Use 3 to 20 characters: English letters, digits, dots or underscores.',
  's93.add.errTelegram':
    'Telegram usernames are 5 to 32 characters, start with a letter and use letters, digits or underscores.',
  's93.add.errDob': 'Pick a date of birth in the past.',
  's93.add.errPhone': 'Enter the phone number without the country code.',
  's93.add.phonePlaceholder': 'e.g. 010 1234 5678',
  's93.add.dupPhone':
    'A client in this workspace already uses this phone number. Check the number or open the existing client.',
  's93.add.dupEmail':
    'A client in this workspace already uses this email address. Check the address or open the existing client.',
  's93.add.dupUsername':
    'This username is already taken. Choose a different username.',
  's93.add.dupGeneric':
    'A client with the same phone number, email or username already exists. Check these three fields, change the one that matches, and try again.',
  's93.add.errPassword': 'The password does not meet the password rules.',
  's93.add.errPackage': 'Choose a package first.',
  's93.add.fixFields': 'Fix the highlighted fields to continue.',
  's93.add.payTitle': 'How will the client pay?',
  's93.add.payFull': 'Pay in full',
  's93.add.payFullHint':
    'One payment for the whole price, collected at approval.',
  's93.add.paySplit': 'Split the price',
  's93.add.paySplitHint':
    'Collect part now and the rest later, or build your own schedule.',
  's93.add.price': 'Package price',
  's93.add.mode': 'Payment plan',
  's93.add.upfrontHelp':
    'The rest is scheduled 30 days later. You can edit the rows below.',
  's93.add.customize': 'Edit as rows',
  's93.add.paymentN': 'Payment {n}',
  's93.add.amountLabel': 'Amount (minor units)',
  's93.add.amountHelp': 'In minor units, for example 50000 is 500.00.',
  's93.add.offsetLabel': 'Due after (days)',
  's93.add.offsetHelp': '0 means collected at approval.',
  's93.add.removeRow': 'Remove payment {n}',
  's93.add.addRow': 'Add a payment',
  's93.add.totalOf': '{total} of {price}',
  's93.add.totalMatches': 'The payments add up to the price.',
  's93.add.totalOff':
    'The payments must add up to the price and fall on increasing days.',
  's93.add.dobDay': 'Day',
  's93.add.dobMonth': 'Month',
  's93.add.dobYear': 'Year',
  's93.add.upfront': 'Amount to collect now (minor units)',
  's93.add.showPassword': 'Show password',
  's93.add.hidePassword': 'Hide password',
  's93.add.strength0': 'Not rated',
  's93.add.strength1': 'Weak',
  's93.add.strength2': 'Fair',
  's93.add.strength3': 'Good',
  's93.add.strength4': 'Strong',
  's93.add.passwordRules': 'At least 8 characters with a digit and a symbol.',
  's93.add.review': 'Review',
  's93.add.reviewName': 'Client',
  's93.add.reviewPackage': 'Package',
  's93.add.reviewPlan': 'Payments',
  's93.add.submitHint': 'Nothing is saved until you create the request.',
  's93.add.chooseTitle': 'How do you want to add the client?',
  's93.add.crumb': 'Clients',
} as const;
