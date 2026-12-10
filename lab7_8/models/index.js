const { DataTypes, Sequelize } = require('sequelize');
const sequelize = new Sequelize(process.env.MYSQL_DATABASE, process.env.MYSQL_USER, process.env.MYSQL_PASSWORD, {
  host: process.env.MYSQL_HOST, port: Number(process.env.MYSQL_PORT || 3306),
  dialect: 'mysql', logging: false,
});

const Student = sequelize.define('Student', {
  name: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: { msg: 'Имя обязательно' }, len: { args: [2, 100], msg: 'Имя: 2–100 символов' } } },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true, validate: { notEmpty: true, isEmail: { msg: 'Неправильный email' } } },
  age: { type: DataTypes.INTEGER, allowNull: false, validate: { isInt: { msg: 'Возраст должен быть целым числом' }, min: { args: [16], msg: 'Возраст от 16 лет' }, max: { args: [100], msg: 'Возраст до 100 лет' } } }
});
const Profile = sequelize.define('Profile', {
  city: { type: DataTypes.STRING(100), allowNull: false, validate: { notEmpty: { msg: 'Город обязателен' } } },
  phone: { type: DataTypes.STRING(30), allowNull: true, validate: { is: { args: /^\+?[0-9\- ()]{7,30}$/, msg: 'Некорректный телефон' } } }
});
const Course = sequelize.define('Course', {
  title: { type: DataTypes.STRING(120), allowNull: false, unique: true, validate: { notEmpty: { msg: 'Название курса обязательно' }, len: { args: [3, 120], msg: 'Название курса: 3–120 символов' } } }
});
const Lesson = sequelize.define('Lesson', {
  title: { type: DataTypes.STRING(120), allowNull: false, validate: { notEmpty: { msg: 'Название урока обязательно' }, len: { args: [3, 120], msg: 'Название урока: 3–120 символов' } } }
});
Student.hasOne(Profile, { foreignKey: { name: 'studentId', allowNull: false }, onDelete: 'CASCADE' });
Profile.belongsTo(Student, { foreignKey: 'studentId' });
Course.hasMany(Lesson, { foreignKey: { name: 'courseId', allowNull: false }, onDelete: 'CASCADE' });
Lesson.belongsTo(Course, { foreignKey: 'courseId' });
Student.belongsToMany(Course, { through: 'StudentCourses', foreignKey: 'studentId' });
Course.belongsToMany(Student, { through: 'StudentCourses', foreignKey: 'courseId' });
module.exports = { sequelize, Student, Profile, Course, Lesson };
