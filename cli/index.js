import Node from '../src';

export default async () => {
    
    let response;

    // TEMPORARY: Commenting out the clipboard prompt for now
    // // 1. Clipboard Prompt - Using clipboard content to ask for reference files    
    // let response = await Node({
    //     type: 'clipboard',
    //     name: 'files',
    //     message: 'Do you want to use the files copied to your clipboard as references?'
    // });
    // console.log("Clipboard content used:", response);

    // 2. Input Prompt - Asking user's name
    response = await Node({
        type: 'input',
        name: 'name',
        message: 'What is your full name?',
        initial: 'John Doe'  // Example of default value
    });
    console.log("User's full name:", response);

    // 3. Password Prompt - Asking for a password (Hidden input)
    response = await Node({
        type: 'password',
        name: 'password',
        message: 'Please enter your password'
    });
    console.log("User's password:", response);

    // 4. Autocomplete Prompt - Allowing the user to select their favorite flavor
    response = await Node({
        type: 'autocomplete',
        name: 'flavor',
        message: 'Pick your favorite flavor',
        limit: 10,
        initial: 2,
        choices: [
            'Almond',
            'Apple',
            'Banana',
            'Blackberry',
            'Blueberry',
            'Cherry',
            'Chocolate',
            'Cinnamon',
            'Coconut',
            'Cranberry',
            'Grape',
            'Nougat',
            'Orange',
            'Pear',
            'Pineapple',
            'Raspberry',
            'Strawberry',
            'Vanilla',
            'Watermelon',
            'Wintergreen'
        ]
    });
    console.log("User's favorite flavor:", response);

    // 5. Confirm Prompt - Simple confirmation question
    response = await Node({
        type: 'confirm',
        name: 'confirm',
        message: 'Do you confirm the provided information is correct?'
    });
    console.log("User confirmation:", response);

    // 6. MultiSelect Prompt - Asking user to select multiple colors
    response = await Node({
        type: 'multiselect',
        name: 'colors',
        message: 'Pick your favorite colors',
        choices: [
            { name: 'red', value: 'Red' },
            { name: 'green', value: 'Green' },
            { name: 'blue', value: 'Blue' },
            { name: 'yellow', value: 'Yellow' }
        ],
        limit: 2  // Limit to 2 selections
    });
    console.log("Selected colors:", response);

    // 7. Number Prompt - Asking user to enter a number
    response = await Node({
        type: 'numeral',
        name: 'age',
        message: 'How old are you?',
        initial: 25
    });
    console.log("User's age:", response);

    // 8. Survey Prompt - Survey question with a scale
    response = await Node({
        type: 'survey',
        name: 'feedback',
        message: 'Please rate the following:',
        scale: [
            { name: '1', message: 'Poor' },
            { name: '5', message: 'Excellent' }
        ],
        choices: [
            { name: 'service', message: 'Service quality' },
            { name: 'price', message: 'Price fairness' }
        ]
    });
    console.log("Survey feedback:", response);
}