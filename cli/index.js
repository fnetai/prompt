import Node from '../src';

export default async () => {

    let response = await Node({
        type: 'clipboard',
        name: 'abcd',
        message: 'What is your name?'
    });

    console.log(response);

    // response = await Node({
    //     // type: 'input',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // });

    // console.log(response);

    // response = await Node([{
    //     type: 'input',
    //     name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);


    // response = await Node([{
    //     // type: 'input',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);

    // response = await Node([{
    //     type: 'password',
    //     // name: 'abcd',
    //     message: 'What is your name?'
    // }]);
    // console.log(response);


    // response = await Node([{
    //     type:"autocomplete",
    //     name: 'flavor',
    //     message: 'Pick your favorite flavor',
    //     limit: 10,
    //     initial: 2,
    //     choices: [
    //         'Almond',
    //         'Apple',
    //         'Banana',
    //         'Blackberry',
    //         'Blueberry',
    //         'Cherry',
    //         'Chocolate',
    //         'Cinnamon',
    //         'Coconut',
    //         'Cranberry',
    //         'Grape',
    //         'Nougat',
    //         'Orange',
    //         'Pear',
    //         'Pineapple',
    //         'Raspberry',
    //         'Strawberry',
    //         'Vanilla',
    //         'Watermelon',
    //         'Wintergreen'
    //     ]
    // }]);

    // console.log(response);
}